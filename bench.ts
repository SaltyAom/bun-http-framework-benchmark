import {
	copyFileSync,
	existsSync,
	mkdtempSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	statSync,
	writeFileSync
} from 'fs'
import { deepStrictEqual } from 'node:assert'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitKeypressEvents } from 'node:readline'
import { extraRoutes } from './src/extra-routes.mjs'

const fullTiming = { duration: 10, warmupDuration: 2, trials: 3 }
const quickTiming = { duration: 3, warmupDuration: 1, trials: 1 }
const minimumSuccessRate = 0.99
const connections = 500
const baseUrl = 'http://127.0.0.1:3000'
const elysiaAot = ['bun/elysia-aot', 'node/elysia-aot']
const queryPath = '/id/42?source=bench&name=alice&tag=sample'
const bodyFile = 'scripts/body.json'
const videoFile = 'public/kyuukurarin.mp4'
const videoSize = statSync(videoFile).size
let videoBytes: Buffer | undefined
const videoHeaders = {
	'Cache-Control': 'no-store',
	'If-None-Match': '"benchmark-force-full-response"'
}

const benchmarks = [
	{ name: 'Ping', args: [`${baseUrl}/`] },
	{ name: 'Query', args: [`${baseUrl}${queryPath}`] },
	{
		name: 'Body',
		args: [
			'-m',
			'POST',
			'-H',
			'Content-Type:application/json',
			'-f',
			bodyFile,
			`${baseUrl}/json`
		]
	},
	{
		name: 'Video',
		connections: 10,
		args: [
			'-H',
			'Cache-Control:no-store',
			'-H',
			'If-None-Match:"benchmark-force-full-response"',
			`${baseUrl}/video`
		]
	}
] as const

const runtimeCommand = {
	node: ['node'],
	deno: ['deno', 'run', '--allow-net', '--allow-env', '--allow-read=public'],
	bun: ['bun']
} as const

type Runtime = keyof typeof runtimeCommand
type BenchmarkResult = {
	name: string
	runtime: Runtime
	throughput: number[]
	bundleSize: number | null
	startupMs: number
	memoryBefore: number | null
	memoryAfter: number | null
}

const sleep = (seconds: number) =>
	new Promise((resolve) => setTimeout(resolve, seconds * 1000))

export const parseRps = (input: string) => {
	const rps = input.trim() === '' ? 0 : Number(input)
	if (!Number.isInteger(rps) || rps < 0)
		throw new Error('RPS must be a non-negative integer')

	return rps
}

export const buildBenchmarkArgs = (
	args: readonly string[],
	rps: number,
	benchmarkConnections = connections,
	seconds = fullTiming.duration
) => [
	'--fasthttp',
	'-c',
	String(benchmarkConnections),
	'-d',
	`${seconds}s`,
	'-p',
	'r',
	'-o',
	'json',
	...(rps ? ['-r', String(rps)] : []),
	...args
]

export const discoverFrameworks = () =>
	readdirSync('src', { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.flatMap((runtime) =>
			readdirSync(`src/${runtime.name}`, { withFileTypes: true })
				.filter(
					(entry) =>
						entry.isDirectory() ||
						entry.name.endsWith('.ts') ||
						entry.name.endsWith('.js')
				)
				.map((entry) =>
					entry.isDirectory()
						? `${runtime.name}/${entry.name}/index`
						: `${runtime.name}/${entry.name.replace(/\.(j|t)s$/, '')}`
				)
		)
		.concat(...elysiaAot)
		.filter((target) => target !== 'node/uws')
		.sort()

export const parseFrameworks = (args: string[], available: string[]) => {
	const requested = args.filter((arg) => arg !== '--interactive')
	if (args.includes('--interactive') && requested.length)
		throw new Error(
			'--interactive cannot be combined with framework arguments'
		)

	const unknown = requested.filter(
		(framework) => !available.includes(framework)
	)
	if (unknown.length)
		throw new Error(`Unknown framework: ${unknown.join(', ')}`)

	return [...new Set(requested)]
}

const selectFrameworks = (frameworks: string[]) =>
	new Promise<string[]>((resolve, reject) => {
		if (!process.stdin.isTTY)
			throw new Error('--interactive requires a terminal')

		let cursor = 0
		let rendered = false
		const selected = new Set<number>()
		const wasRaw = Boolean(process.stdin.isRaw)
		const render = () => {
			if (rendered) process.stdout.write(`\x1b[${frameworks.length}A`)
			process.stdout.write(
				frameworks
					.map(
						(framework, index) =>
							`\x1b[2K${index === cursor ? '❯' : ' '} [${selected.has(index) ? 'x' : ' '}] ${framework}\n`
					)
					.join('')
			)
			rendered = true
		}
		const finish = (error?: Error) => {
			process.stdin.setRawMode(wasRaw)
			process.stdin.off('keypress', onKeypress)
			if (error) process.stdin.pause()
			process.stdout.write('\n')
			if (error) reject(error)
			else resolve(frameworks.filter((_, index) => selected.has(index)))
		}
		const onKeypress = (
			input: string,
			key: { name?: string; ctrl?: boolean }
		) => {
			if (key.ctrl && key.name === 'c')
				return finish(new Error('Interactive benchmark cancelled'))
			if (key.name === 'return' || key.name === 'enter') {
				if (selected.size) return finish()
				process.stdout.write('\x07')
				return
			}
			if (key.name === 'space' || input === ' ')
				selected.has(cursor)
					? selected.delete(cursor)
					: selected.add(cursor)
			if (key.name === 'up')
				cursor = (cursor - 1 + frameworks.length) % frameworks.length
			else if (key.name === 'down')
				cursor = (cursor + 1) % frameworks.length
			else if (key.name !== 'space' && input !== ' ') return
			render()
		}

		console.log('\nFrameworks (↑/↓ move, Space toggle, Enter confirm):')
		emitKeypressEvents(process.stdin)
		process.stdin.setRawMode(true)
		process.stdin.resume()
		process.stdin.on('keypress', onKeypress)
		render()
	})

const interactiveOptions = async (frameworks: string[]) => {
	const selected = await selectFrameworks(frameworks)

	while (true) {
		try {
			const rps = parseRps(
				prompt('RPS limit (Enter = unlimited): ') ?? ''
			)
			process.stdin.pause()
			return { frameworks: selected, rps }
		} catch (error) {
			console.error((error as Error).message)
		}
	}
}

export const ensurePortFree = async () => {
	try {
		const socket = await Bun.connect({
			hostname: '127.0.0.1',
			port: 3000,
			socket: { data() {} }
		})
		socket.end()
	} catch {
		return
	}
	throw new Error('Port 3000 is in use. Stop the existing listener before benchmarking.')
}

const builtFile = (target: string) =>
	target === 'bun/hamur/index'
		? 'src/bun/hamur/.output/server/index.mjs'
		: `dist/${target}/index.${target === 'node/effect' ? 'mjs' : 'js'}`

export const startServer = (target: string, quiet = false) => {
	let [runtime, framework, index] = target.split('/') as [
		Runtime,
		string,
		string | undefined
	]
	if (index) framework += '/index'

	const source = existsSync(`src/${runtime}/${framework}.ts`)
		? `src/${runtime}/${framework}.ts`
		: `src/${runtime}/${framework}.js`
	const file = runtime === 'deno' ? source : builtFile(target)
	const startedAt = performance.now()
	const server = Bun.spawn({
		cmd: [...runtimeCommand[runtime], file],
		env: {
			...Bun.env,
			NODE_ENV: 'production',
			...(target === 'node/adonis/index'
				? {
						HOST: '127.0.0.1',
						PORT: '3000',
						APP_KEY: 'benchmark-key-0123456789abcdef',
						APP_NAME: 'benchmark',
						DRIVE_DISK: 'local'
					}
				: {})
		},
		stdout: quiet ? 'ignore' : 'inherit',
		stderr: 'inherit'
	})

	return {
		pid: server.pid,
		startedAt,
		stop: async () => {
			if (server.exitCode === null) server.kill()
			await server.exited
		}
	}
}

export const buildFramework = async (target: string) => {
	if (target.startsWith('deno/')) return null

	const build = Bun.spawn({
		cmd: ['bun', 'scripts/build-framework.ts', target],
		stdout: 'inherit',
		stderr: 'inherit'
	})
	if ((await build.exited) !== 0) throw new Error(`${target} build failed`)

	return statSync(builtFile(target)).size
}

export const waitForStartup = async (startedAt: number) => {
	let lastError: unknown
	while (performance.now() - startedAt < 10_000) {
		try {
			const response = await request(baseUrl)
			return { response, startupMs: performance.now() - startedAt }
		} catch (error) {
			lastError = error
			await sleep(0.001)
		}
	}

	throw new Error(`Server did not start within 10s: ${lastError}`)
}

const request = (url: string | URL, init?: RequestInit) =>
	fetch(url, {
		...init,
		redirect: 'manual',
		signal: AbortSignal.timeout(5000)
	})

const checkResponse = (response: Response, label: string, contentType?: string) => {
	if (!response.ok)
		throw new Error(`${label}: Expected 2xx, got ${response.status}`)
	if (
		contentType &&
		response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== contentType
	)
		throw new Error(`${label}: Expected Content-Type ${contentType}`)
}

export const validateServer = async (index: Response, origin: string | URL = baseUrl) => {
	const getResponse = (path: string, init?: RequestInit) => request(new URL(path, origin), init)
	checkResponse(index, 'Ping', 'text/plain')
	if ((await index.text()) !== 'Hi') throw new Error('Ping: Unexpected body')

	const missing = await getResponse('/benchmark-missing')
	await missing.body?.cancel()
	if (missing.status !== 404)
		throw new Error(`Missing route: Expected 404, got ${missing.status}`)

	for (const [path, expected] of [
		['/id/1?name=bun', '1 bun'],
		[queryPath, '42 alice'],
		['/id/7?username=unused', '7 ']
	]) {
		const query = await getResponse(path)
		checkResponse(query, path, 'text/plain')
		if (query.headers.get('X-Powered-By') !== 'benchmark')
			throw new Error(`${path}: Expected X-Powered-By benchmark`)
		if ((await query.text()) !== expected)
			throw new Error(`${path}: Unexpected body`)
	}

	for (const payload of [
		readFileSync(bodyFile, 'utf8'),
		'{ "sample": [1, null, false], "nested": { "value": "test" } }'
	]) {
		const body = await getResponse('/json', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: payload
		})
		checkResponse(body, 'Body', 'application/json')
		const serialized = await body.text()
		if (serialized === payload) throw new Error('Body: Echoed the raw request')
		deepStrictEqual(JSON.parse(serialized), JSON.parse(payload), 'Body: Unexpected JSON')
	}

	const video = await getResponse('/video', { headers: videoHeaders })
	checkResponse(video, 'Video', 'video/mp4')
	if (video.status !== 200) throw new Error(`Video: Expected 200, got ${video.status}`)
	videoBytes ??= readFileSync(videoFile)
	if (!Buffer.from(await video.arrayBuffer()).equals(videoBytes))
		throw new Error('Video: Response differs from the source file')

	for (const route of extraRoutes) {
		const path = route.replace(/:[^/]+/g, 'verify')
		for (const [method, url] of [['GET', path], ['POST', `${path}/submit`]]) {
			const response = await getResponse(url, { method })
			checkResponse(response, `${method} ${url}`)
			if ((await response.text()) !== 'ok')
				throw new Error(`${method} ${url}: Unexpected body`)
		}
	}
}

const memoryUsage = async (pid: number) => {
	const process = Bun.spawn({
		cmd: ['ps', '-o', 'rss=', '-p', String(pid)],
		stdout: 'pipe',
		stderr: 'ignore'
	})
	const output = await new Response(process.stdout).text()
	await process.exited
	const rss = output.trim()
	const rssKb = rss ? Number(rss) : Number.NaN

	return Number.isFinite(rssKb) ? rssKb * 1024 : null
}

export const measureThroughput = (output: string, minimumBytesPerResponse = 0) => {
	const result = JSON.parse(output)?.result
	const { req2xx, req1xx, req3xx, req4xx, req5xx, others, timeTakenSeconds, bytesRead } = result ?? {}
	const counts = [req2xx, req1xx, req3xx, req4xx, req5xx, others]
	if (
		counts.some((count) => !Number.isSafeInteger(count) || count < 0) ||
		!Number.isFinite(timeTakenSeconds) || timeTakenSeconds <= 0
	)
		throw new Error('Bombardier returned invalid measurement data')

	const total = counts.reduce((sum, count) => sum + count, 0)
	if (!total || req2xx / total < minimumSuccessRate)
		throw new Error(`Only ${req2xx}/${total} requests succeeded (requires 99%)`)
	if (
		minimumBytesPerResponse &&
		(!Number.isFinite(bytesRead) || bytesRead < req2xx * minimumBytesPerResponse)
	)
		throw new Error('Video: Transferred fewer bytes than the successful responses require')

	return req2xx / timeTakenSeconds
}

const runBombardier = async (args: string[]) => {
	const command = ['bombardier', ...args]
	const display = command
		.map((argument) =>
			/^[\w./:=-]+$/.test(argument)
				? argument
				: `'${argument.replaceAll("'", "'\\''")}'`
		)
		.join(' ')

	const process = Bun.spawn({
		cmd: command,
		env: Bun.env,
		stdout: 'pipe',
		stderr: 'pipe'
	})
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(process.stdout).text(),
		new Response(process.stderr).text(),
		process.exited
	])
	if (exitCode !== 0)
		throw new Error(stderr.trim() || `bombardier exited with ${exitCode}`)

	return { command: display, output: stdout.trim() }
}

const runFramework = async (
	target: string,
	rps: number,
	outputDir: string,
	{ duration, warmupDuration, trials }: typeof fullTiming
): Promise<BenchmarkResult | null> => {
	const [runtime, framework] = target.split('/') as [Runtime, string]
	const raw: string[] = []

	console.log(`\n${framework} (${runtime})`)
	try {
		const bundleSize = await buildFramework(target)
		const server = startServer(target)
		try {
			const { response, startupMs } = await waitForStartup(server.startedAt)
			await validateServer(response)
			const memoryBefore = await memoryUsage(server.pid)
			const throughput: number[] = []
			raw.push(
				`Bundle: ${formatBytes(bundleSize)}`,
				`Startup: ${startupMs.toFixed(1)} ms`,
				`Memory before: ${formatMemory(memoryBefore)}`
			)

			for (const benchmark of benchmarks) {
				const concurrency = 'connections' in benchmark
					? benchmark.connections
					: connections
				const warmup = await runBombardier(
					buildBenchmarkArgs(benchmark.args, rps, concurrency, warmupDuration)
				)
				raw.push(`\n${benchmark.name} warmup\n${warmup.command}\n${warmup.output}`)
				const samples: number[] = []
				for (let trial = 1; trial <= trials; trial++) {
					const label = `${benchmark.name} trial ${trial}`
					try {
						const result = await runBombardier(
							buildBenchmarkArgs(benchmark.args, rps, concurrency, duration)
						)
						raw.push(`\n${label}\n${result.command}\n${result.output}`)
						const rate = measureThroughput(
							result.output,
							benchmark.name === 'Video' ? videoSize : 0
						)
						samples.push(rate)
						console.log(`${label}: ${formatNumber(rate)} successful req/s`)
					} catch (error) {
						throw new Error(`${label}: ${(error as Error).message}`)
					}
				}
				samples.sort((a, b) => a - b)
				throughput.push(samples[Math.floor(trials / 2)]!)
			}

			const memoryAfter = await memoryUsage(server.pid)
			raw.push(`\nMemory after: ${formatMemory(memoryAfter)}`)
			return { name: framework, runtime, throughput, bundleSize, startupMs, memoryBefore, memoryAfter }
		} finally {
			await server.stop()
		}
	} catch (error) {
		const message = `${target}: ${(error as Error)?.message || error}`
		raw.push(message)
		console.error(message)
		return null
	} finally {
		mkdirSync(join(outputDir, runtime), { recursive: true })
		writeFileSync(join(outputDir, runtime, `${framework}.txt`), raw.join('\n') + '\n')
	}
}

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })
const formatNumber = (value: number) => number.format(value)
const formatBytes = (bytes: number | null) =>
	bytes === null
		? 'n/a'
		: `${(bytes / (bytes < 1024 * 1024 ? 1024 : 1024 * 1024)).toFixed(1)} ${bytes < 1024 * 1024 ? 'KB' : 'MB'}`
const formatMemory = (bytes: number | null) =>
	bytes === null ? 'n/a' : `${(bytes / 1024 / 1024).toFixed(1)} MB`
const formatMemoryPair = (before: number | null, after: number | null) =>
	before === null || after === null
		? 'n/a'
		: `${(before / 1024 / 1024).toFixed(1)} / ${(after / 1024 / 1024).toFixed(1)} MB`

export const renderReadme = (
	template: string,
	values: { results: string; uname: string }
) => {
	for (const name of ['results', 'uname'] as const) {
		const token = `{{${name}}}`
		if (template.split(token).length !== 2)
			throw new Error(`README.template.md must contain exactly one ${token}`)
	}

	return template.replace(/\{\{(results|uname)\}\}/g, (_, name: string) =>
		name === 'results' ? values.results : values.uname
	)
}

export const renderResults = (results: BenchmarkResult[]) => {
	const headers = [
		'Framework',
		'Runtime',
		'Geomean',
		'Ping',
		'Query',
		'Body',
		'Video',
		'Bundle Size',
		'Startup',
		'Memory Before/After'
	]
	const rows = results
		.map((result) => {
			if (
				result.throughput.length !== benchmarks.length ||
				result.throughput.some((value) => !Number.isFinite(value) || value <= 0)
			)
				throw new Error(`Invalid throughput for ${result.runtime}/${result.name}`)
			const logTotal = result.throughput.reduce((total, value) => total + Math.log(value), 0)
			return { ...result, geomean: Math.exp(logTotal / benchmarks.length) }
		})
		.sort((a, b) =>
			b.geomean - a.geomean || a.runtime.localeCompare(b.runtime) || a.name.localeCompare(b.name)
		)
		.map((result) => [
			result.name,
			result.runtime,
			formatNumber(result.geomean),
			...result.throughput.map(formatNumber),
			formatBytes(result.bundleSize),
			`${result.startupMs.toFixed(1)} ms`,
			formatMemoryPair(result.memoryBefore, result.memoryAfter)
		])
	const widths = headers.map((header, index) =>
		Math.max(header.length, ...rows.map((row) => row[index]!.length))
	)
	const row = (cells: string[], header = false) =>
		`| ${cells
			.map((cell, index) =>
				header || index < 2
					? cell.padEnd(widths[index]!)
					: cell.padStart(widths[index]!)
			)
			.join(' | ')} |`
	const divider = widths.map((width, index) =>
		index < 2 ? '-'.repeat(width) : `${'-'.repeat(width - 1)}:`
	)

	return [
		row(headers, true),
		row(divider, true),
		...rows.map((cells) => row(cells))
	].join('\n')
}

const main = async () => {
	const discovered = discoverFrameworks()
	const args = Bun.argv.slice(2)
	const quick = args.includes('--quick')
	const timing = quick ? quickTiming : fullTiming
	const requested = parseFrameworks(args.filter((arg) => arg !== '--quick'), discovered)
	const options = args.includes('--interactive')
		? await interactiveOptions(discovered)
		: {
				frameworks: requested.length ? requested : discovered,
				rps: 0
			}
	const template = readFileSync('README.template.md', 'utf8')
	renderReadme(template, { results: '', uname: '' })
	const system = Bun.spawnSync(['uname', '-a'])
	const uname = system.stdout.toString().trim()
	if (system.exitCode !== 0 || !uname)
		throw new Error(
			`uname -a failed: ${system.stderr.toString().trim() || 'no system information returned'}`
		)
	if (!Bun.which('bombardier')) throw new Error('Install Bombardier and add it to PATH')
	await ensurePortFree()

	console.log(`\n${options.frameworks.length} frameworks`)
	options.frameworks.forEach((framework) => console.log(`- ${framework}`))
	const secondsPerTarget = benchmarks.length * (timing.warmupDuration + timing.trials * timing.duration)
	const totalSeconds = options.frameworks.length * secondsPerTarget
	const loadTime = totalSeconds < 60 ? `${totalSeconds}s` : `about ${Math.ceil(totalSeconds / 60)} min`
	console.log(
		`Mode: ${quick ? 'quick' : 'full'}\nRPS: ${options.rps || 'unlimited'}\nLoad time: ${loadTime} plus setup`
	)

	const outputDir = mkdtempSync(join(tmpdir(), 'http-framework-benchmark-'))
	console.log(`Run output: ${outputDir}`)
	const results: BenchmarkResult[] = []
	const failures: string[] = []
	for (const framework of options.frameworks) {
		const result = await runFramework(framework, options.rps, outputDir, timing)
		if (result) results.push(result)
		else failures.push(framework)
	}

	const table = renderResults(results)
	const markdown = quick
		? `# Quick endpoint benchmark\n\n${timing.warmupDuration}s warmup and one ${timing.duration}s trial per workload.\n\n${table}`
		: table
	const reportPath = join(outputDir, 'results.md')
	const metadataPath = join(outputDir, 'run.txt')
	const tools = ['bun', 'bombardier', ...new Set(
		options.frameworks.map((target) => target.split('/')[0]).filter((runtime) => runtime !== 'bun')
	)]
	const versions = tools.map((tool) => {
		const executable = Bun.which(tool)
		if (!executable) return `${tool} unavailable`
		const version = Bun.spawnSync([executable, '--version'])
		return version.stdout.toString().trim() ||
			version.stderr.toString().trim() ||
			`${tool} version unavailable`
	})
	writeFileSync(metadataPath, [
		uname,
		...versions,
		`Mode: ${quick ? 'quick' : 'full'}`,
		`Per workload: ${timing.warmupDuration}s warmup, ${timing.trials} × ${timing.duration}s timed`,
		`RPS: ${options.rps || 'unlimited'}`,
		`Targets: ${options.frameworks.join(', ')}`,
		`Failed targets: ${failures.join(', ') || 'none'}`
	].join('\n') + '\n')
	const failed = failures.length > 0
	writeFileSync(reportPath, markdown)
	if (!quick && !failed && options.rps === 0 && results.length === discovered.length) {
		for (const { runtime, name } of results) {
			mkdirSync(join('results', runtime), { recursive: true })
			copyFileSync(
				join(outputDir, runtime, `${name}.txt`),
				join('results', runtime, `${name}.txt`)
			)
		}
		copyFileSync(reportPath, 'results/results.md')
		copyFileSync(metadataPath, 'results/run.txt')
		writeFileSync('README.md', renderReadme(template, { results: markdown, uname }))
	}
	if (failed) process.exitCode = 1
	console.log(`\n${markdown}`)
}

if (import.meta.main)
	main().catch((error) => {
		if ((error as Error).message === 'Interactive benchmark cancelled') {
			process.exitCode = 130
			return
		}
		console.error(error)
		process.exitCode = 1
	})
