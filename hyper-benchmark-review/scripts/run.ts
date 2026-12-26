// Runs the whole review on this machine, writes results/<machine>/report.md and
// adds the results to README.md.
//
//   bunx bun@1.5.0 scripts/run.ts quick   checks that everything works, numbers mean nothing
//   bunx bun@1.5.0 scripts/run.ts         the real run
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism, cpus, loadavg, release, totalmem } from 'node:os'

const quick = process.argv[2] === 'quick'
if (!['darwin', 'linux'].includes(process.platform))
	throw new Error('Only macOS and Linux are supported')
if (Bun.version !== '1.5.0')
	throw new Error(`Needs Bun 1.5.0, this is ${Bun.version}. Use: bunx bun@1.5.0 scripts/run.ts`)

const { bun, machine: name, resultsDir: dir, root, work } = await import('./lib')
const machine = quick ? `${name}-quick` : name
const resultsDir = quick ? `${dir}-quick` : dir
mkdirSync(resultsDir, { recursive: true })

const mac = process.platform === 'darwin'
const read = (...cmd: string[]) => {
	try {
		return Bun.spawnSync(cmd).stdout.toString().trim()
	} catch {
		return ''
	}
}
const power = mac ? (/'(.+)'/.exec(read('pmset', '-g', 'batt'))?.[1] ?? 'unknown') : 'unknown'
const lowPower = mac && /lowpowermode\s+1/.test(read('pmset', '-g'))
const load = loadavg()[0]!

const system = {
	CPU: cpus()[0]?.model,
	Cores: mac
		? `${read('sysctl', '-n', 'hw.perflevel0.physicalcpu') || cpus().length} performance, ${read('sysctl', '-n', 'hw.perflevel1.physicalcpu') || 0} efficiency`
		: availableParallelism(),
	Model: mac ? read('sysctl', '-n', 'hw.model') : undefined,
	RAM: `${Math.round(totalmem() / 2 ** 30)} GB`,
	OS: `${mac ? `macOS ${read('sw_vers', '-productVersion')}` : `Linux ${release()}`} (${process.arch})`,
	Power: mac ? `${power}${lowPower ? ', Low Power Mode on' : ''}` : undefined,
	'Load average at start': load.toFixed(2),
	Bun: `${Bun.version} (${Bun.revision.slice(0, 9)})`,
	Date: new Date().toISOString().slice(0, 10)
}

const warnings = [
	power.includes('Battery') && 'Running on battery. Plug the laptop in.',
	lowPower && 'Low Power Mode is on. Turn it off.',
	load > availableParallelism() / 4 && `Load average is ${load.toFixed(1)}. Close other apps.`
].filter((warning) => typeof warning === 'string')
for (const warning of warnings) console.warn(`Warning: ${warning}`)

// Keeps a Mac awake until this process ends
if (mac) Bun.spawn(['caffeinate', '-dims', '-w', String(process.pid)]).unref()

const steps: [title: string, script: string, env?: Record<string, string>][] = [
	['Setup', 'setup.ts'],
	['Setup, apps with schemas', 'setup-schema.ts'],
	['Counting, published runner', 'counting.ts'],
	['Counting, patched runner', 'counting.ts', { HYPER_RUNNER: `${work}/hyper-fixed/tools/bench-techempower.ts` }],
	['Comparison with the fixes applied', 'corrected.ts'],
	['Load clients', 'client.ts'],
	['Latency at a fixed rate', 'latency.ts'],
	['Elysia AOT plugin, no schemas', 'aot.ts'],
	['Elysia AOT plugin, startup with schemas', 'schema-startup.ts'],
	['Elysia AOT plugin, throughput with schemas', 'schema.ts'],
	['bench:full wiring', 'wiring.ts'],
	['2 s vs 30 s runs', 'duration.ts']
]
const small = { ROUNDS: '2', TRIALS: '1', SECONDS_PER_RUN: '1', SHORT: '1', LONG: '1', LONG_SECONDS: '4' }

writeFileSync(`${resultsDir}/system.json`, JSON.stringify(system, null, '\t') + '\n')

let report = `# Results: ${machine}\n\n${quick ? '**Quick check. These numbers mean nothing.**\n\n' : ''}`
for (const [key, value] of Object.entries(system))
	if (value !== undefined) report += `- ${key}: ${value}\n`
for (const warning of warnings) report += `- **Warning:** ${warning}\n`

const failed: string[] = []
const began = performance.now()
for (const [index, [title, script, env]] of steps.entries()) {
	console.log(`\n[${index + 1}/${steps.length}] ${title}`)
	const started = performance.now()
	const child = Bun.spawn([bun, `${root}/scripts/${script}`], {
		cwd: root,
		env: { ...process.env, MACHINE: machine, ...(quick ? small : {}), ...env },
		stdout: 'pipe',
		stderr: 'inherit'
	})
	const output = (await new Response(child.stdout).text()).trim()
	const ok = (await child.exited) === 0
	const seconds = Math.round((performance.now() - started) / 1000)
	console.log(output)
	console.log(`${ok ? 'done' : 'FAILED'} in ${seconds} s`)

	report += `\n## ${title}\n\n${ok ? '' : '**This step failed.**\n\n'}${output}\n`
	writeFileSync(`${resultsDir}/report.md`, report)
	if (ok) continue
	failed.push(title)
	if (script.startsWith('setup')) break
}

console.log(`\nFinished in ${Math.round((performance.now() - began) / 60_000)} min: results/${machine}/report.md`)
if (failed.length) {
	console.error(`Failed: ${failed.join(', ')}. README.md was not changed.`)
	process.exit(1)
}
// The quick check has no 30 s runs, so there is nothing to add
if (!quick)
	Bun.spawnSync([bun, `${root}/scripts/readme.ts`], {
		env: { ...process.env, MACHINE: machine },
		stdout: 'inherit',
		stderr: 'inherit'
	})
