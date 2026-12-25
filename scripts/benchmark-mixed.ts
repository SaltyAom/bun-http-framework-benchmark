import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import {
	buildFramework,
	discoverFrameworks,
	ensurePortFree,
	parseFrameworks,
	startServer,
	validateServer,
	waitForStartup
} from '../bench'

const latencyBudgetMs = 50
const failureBudget = 0.01

type LoadSummary = {
	completed: number
	failed: number
	timedOut: number
	dropped: number
	p50: number | null
	p95: number | null
	p99: number | null
}

export const scoreTrial = (summary: LoadSummary, rate: number, seconds: number) => {
	const { completed, failed, timedOut, dropped, p50, p95, p99 } = summary
	const counts = [completed, failed, timedOut, dropped]
	const timings = [p50, p95, p99]
	if (
		counts.some((count) => !Number.isSafeInteger(count) || count < 0) ||
		timedOut > failed || failed > completed ||
		timings.some((time) => completed ? time === null || !Number.isFinite(time) || time < 0 : time !== null)
	)
		throw new Error('Invalid k6 summary')

	// Account for arrivals the client missed even if k6 did not flag them as dropped.
	const missed = Math.max(dropped, rate * seconds - completed)
	const offered = completed + missed
	const failureRate = (failed + missed) / offered

	return {
		...summary,
		rate,
		missed,
		failureRate,
		timeoutRate: timedOut / offered,
		goodput: (completed - failed) / seconds,
		passes: p99 !== null && p99 <= latencyBudgetMs && failureRate <= failureBudget
	}
}

type Trial = ReturnType<typeof scoreTrial>

const positiveInteger = (value: string) => {
	const number = Number(value)
	if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1)
		throw new Error(`Expected a positive integer, got "${value}"`)
	return number
}

const runLoad = async (k6: string, directory: string, rate: number, seconds: number, label: string) => {
	const env = Object.fromEntries(Object.entries(Bun.env).filter(([name]) => !name.startsWith('K6_')))
	const child = Bun.spawn({
		cmd: [k6, 'run', '--quiet', '--no-usage-report', 'scripts/mixed-api.k6.js'],
		env: { ...env, BENCH_RATE: String(rate), BENCH_SECONDS: String(seconds) },
		stdout: 'pipe',
		stderr: 'pipe'
	})
	const [stdout, stderr, code] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited
	])
	writeFileSync(join(directory, `${label}.json`), stdout)
	if (stderr) writeFileSync(join(directory, `${label}.log`), stderr)
	if (code !== 0) throw new Error(`k6 exited with code ${code}. See ${join(directory, `${label}.log`)}`)
	return scoreTrial(JSON.parse(stdout), rate, seconds)
}

const formatMs = (value: number | null) => value === null ? 'n/a' : value.toFixed(2)
const formatFailure = (value: number) => `${(value * 100).toFixed(2)}%`

const renderReport = (results: Map<string, Trial[]>, rates: number[], seconds: number) => {
	const sweep = rates.length > 1
	const capacity = [...results].map(([target, trials]) => ({
		target,
		comparison: trials[0]!,
		rate: Math.max(0, ...trials.filter((trial) => trial.passes).map((trial) => trial.rate))
	})).sort((a, b) => b.rate - a.rate || a.target.localeCompare(b.target))
	const lines = [
		'# Mixed API benchmark',
		'',
		sweep
			? `Rates tested are ${rates.join(', ')} RPS for ${seconds}s each.`
			: `Each target ran at ${rates[0]} RPS for ${seconds}s.`,
		`Passing requires p99 ≤ ${latencyBudgetMs} ms and failed or missed arrivals ≤ ${failureBudget * 100}%.`,
		'',
		`## Fixed-load comparison at ${rates[0]} RPS`,
		'',
		`| Target | Successful RPS | p50 ms | p95 ms | p99 ms | Failed or missed | Timeout rate | ${sweep ? 'Highest passing tested RPS' : 'Pass'} |`,
		'| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
		...capacity.map(({ target, rate, comparison }) =>
			`| ${target} | ${comparison.goodput.toFixed(1)} | ${formatMs(comparison.p50)} | ${formatMs(comparison.p95)} | ${formatMs(comparison.p99)} | ${formatFailure(comparison.failureRate)} | ${formatFailure(comparison.timeoutRate)} | ${sweep ? rate || 'None' : comparison.passes ? 'Yes' : 'No'} |`
		)
	]
	if (sweep)
		lines.push(
			'',
			'## Rate sweep',
			'',
			'| Target | Target RPS | Successful RPS | p50 ms | p95 ms | p99 ms | Failed or missed | Failed requests | Timeouts | Missed arrivals | Pass |',
			'| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
			...[...results].flatMap(([target, trials]) =>
				trials.map((trial) =>
					`| ${target} | ${trial.rate} | ${trial.goodput.toFixed(1)} | ${formatMs(trial.p50)} | ${formatMs(trial.p95)} | ${formatMs(trial.p99)} | ${formatFailure(trial.failureRate)} | ${trial.failed} | ${trial.timedOut} | ${trial.missed} | ${trial.passes ? 'Yes' : 'No'} |`
				)
			)
		)
	return lines.join('\n') + '\n'
}

const main = async () => {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			capacity: { type: 'boolean', default: false },
			rates: { type: 'string' },
			seconds: { type: 'string' }
		}
	})
	const rateList = values.rates ?? (values.capacity ? '1000,5000,10000,20000' : '1000')
	const rates = [...new Set(rateList.split(',').map(positiveInteger))].sort((a, b) => a - b)
	const sweep = rates.length > 1
	const warmupSeconds = sweep ? 5 : 2
	const seconds = positiveInteger(values.seconds ?? (sweep ? '20' : '10'))
	if (!Number.isSafeInteger(rates.at(-1)! * seconds))
		throw new Error('The rate and duration produce too many scheduled arrivals')
	const available = discoverFrameworks()
	const selected = parseFrameworks(positionals, available)
	const targets = selected.length ? selected : available
	const k6 = Bun.which('k6')
	if (!k6) throw new Error('Install Grafana k6 and add it to PATH')
	await ensurePortFree()

	const output = mkdtempSync(join(tmpdir(), 'http-mixed-api-benchmark-'))
	console.log(`Run output: ${output}`)
	const secondsPerTarget = warmupSeconds + rates.length * seconds
	console.log(`${targets.length} targets × ${secondsPerTarget}s of load each, plus setup`)
	const results = new Map<string, Trial[]>()
	const failures: string[] = []
	for (const target of targets) {
		const directory = join(output, target)
		mkdirSync(directory, { recursive: true })
		console.log(`\n${target}`)
		try {
			await buildFramework(target)
			const server = startServer(target)
			try {
				const { response } = await waitForStartup(server.startedAt)
				await validateServer(response)
				await runLoad(k6, directory, rates[0]!, warmupSeconds, 'warmup')
				const trials: Trial[] = []
				for (const rate of rates) {
					const trial = await runLoad(k6, directory, rate, seconds, String(rate))
					trials.push(trial)
					console.log(`${rate} RPS | p99 ${formatMs(trial.p99)} ms | ${formatFailure(trial.failureRate)} failed or missed`)
				}
				results.set(target, trials)
			} finally {
				await server.stop()
			}
		} catch (error) {
			const message = `${target}: ${(error as Error).message}`
			console.error(message)
			failures.push(message)
		}
	}

	const report = renderReport(results, rates, seconds)
	const system = Bun.spawnSync(['uname', '-a']).stdout.toString().trim()
	const versions = [
		Bun.spawnSync([k6, 'version']).stdout.toString().trim(),
		`Bun ${Bun.version}`,
		...['node', 'deno']
			.filter((runtime) => targets.some((target) => target.startsWith(`${runtime}/`)))
			.map((runtime) => {
				const executable = Bun.which(runtime)
				return executable
					? `${runtime} ${Bun.spawnSync([executable, '--version']).stdout.toString().trim()}`
					: `${runtime} unavailable`
			})
	]
	writeFileSync(join(output, 'results.md'), report)
	writeFileSync(join(output, 'run.txt'), [system, ...versions, ...failures].join('\n') + '\n')
	console.log(`\n${report}`)
	if (failures.length) process.exitCode = 1
}

if (import.meta.main)
	main().catch((error) => {
		console.error(error)
		process.exitCode = 1
	})
