import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { resolve } from 'node:path'

export const root = resolve(import.meta.dir, '..')
export const work = `${root}/.work`
export const bin = `${work}/bin`
export const hyperDir = `${work}/hyper`
export const hyperCommit = 'ee967594bdb1fb13c5b4a8e075063560d5436725'
export const bombardier = process.env.BOMBARDIER ?? 'bombardier'
// Point this at a patched copy to test a fix
export const runner =
	process.env.HYPER_RUNNER ?? `${hyperDir}/tools/bench-techempower.ts`
export const connections = 64

const body = '{"name":"Ada","role":"admin"}'
const get = (path: string) =>
	`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n`

// Raw requests are byte-identical to the ones in Hyper's runner
export const scenarios = {
	plaintext: { path: '/plaintext', raw: get('/plaintext'), args: [] },
	json: { path: '/json', raw: get('/json'), args: [] },
	params: {
		path: '/users/42?name=ada',
		raw: get('/users/42?name=ada'),
		args: []
	},
	post: {
		path: '/users',
		raw: `POST /users HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: keep-alive\r\n\r\n${body}`,
		args: ['-m', 'POST', '-H', 'Content-Type: application/json', '-b', body]
	}
} as const
export type Scenario = keyof typeof scenarios

export const shuffle = <T>(items: readonly T[]) => {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[out[i], out[j]] = [out[j]!, out[i]!]
	}
	return out
}

export const median = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b)
	const mid = sorted.length >> 1
	return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

export const k = (value: number) => `${(value / 1000).toFixed(1)}k`

/** "median (min-max)" */
export const summary = (values: number[]) =>
	`${k(median(values))} (${k(Math.min(...values))}-${k(Math.max(...values))})`

export const table = (header: string[], rows: (string | number)[][]) =>
	[header, header.map(() => '---'), ...rows]
		.map((row) => `| ${row.join(' | ')} |`)
		.join('\n')

export const startServer = async (name: string) => {
	const child = Bun.spawn([`${bin}/${name}`], {
		env: { ...process.env, NODE_ENV: 'production', PORT: '0' },
		stdout: 'pipe',
		stderr: 'ignore'
	})
	const { value } = await child.stdout.getReader().read()
	const port = /READY:(\d+)/.exec(new TextDecoder().decode(value))?.[1]
	if (!port) throw new Error(`${name} did not start`)

	return {
		port: Number(port),
		rssMb: () =>
			Number(
				/VmRSS:\s+(\d+)/.exec(
					readFileSync(`/proc/${child.pid}/status`, 'utf8')
				)?.[1]
			) / 1024,
		/** CPU time used so far, all threads. Assumes the usual 100 Hz clock. */
		cpuMs: () => {
			const stat = readFileSync(`/proc/${child.pid}/stat`, 'utf8')
			const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
			return (Number(fields[11]) + Number(fields[12])) * 10
		},
		stop: async () => {
			child.kill()
			await child.exited
		}
	}
}

/** Runs the load worker from Hyper's own runner, unmodified. */
export const hyperLoad = async (options: {
	port: number
	raw: string
	workers?: number
	pipeline?: number
	durationMs?: number
	warmupMs?: number
}) => {
	const { port, raw, workers = 2, pipeline = 1 } = options
	const children = Array.from({ length: workers }, () =>
		Bun.spawn(['bun', 'run', runner], {
			env: {
				...process.env,
				TFB_LOAD_WORKER: '1',
				TFB_PORTS: String(port),
				TFB_RAW_REQ: raw,
				TFB_CONNS: String(Math.floor(connections / workers)),
				TFB_PIPELINE: String(pipeline),
				TFB_DURATION_MS: String(options.durationMs ?? 2000),
				TFB_WARMUP_MS: String(options.warmupMs ?? 1200)
			},
			stdout: 'pipe',
			stderr: 'pipe'
		})
	)
	let rps = 0
	let completed = 0
	let exitCode = 0
	let stderr = ''
	for (const child of children) {
		const [out, err] = await Promise.all([
			new Response(child.stdout).text(),
			new Response(child.stderr).text()
		])
		exitCode ||= await child.exited
		stderr ||= err.trim()
		if (!out.trim()) continue
		const result = JSON.parse(out)
		completed += result.completed
		rps += result.completed / result.elapsedSec
	}
	return { rps: Math.round(rps), completed, exitCode, stderr }
}

/** Runs bombardier and fails on anything that is not a 2xx. */
export const bombard = async (
	port: number,
	scenario: Scenario,
	seconds: number,
	rate?: number
) => {
	const { path, args } = scenarios[scenario]
	const child = Bun.spawn(
		[
			bombardier,
			'--fasthttp',
			'-c',
			String(connections),
			'-d',
			`${seconds}s`,
			'-l',
			'-p',
			'r',
			'-o',
			'json',
			...(rate ? ['-r', String(rate)] : []),
			...args,
			`http://127.0.0.1:${port}${path}`
		],
		{ stdout: 'pipe', stderr: 'ignore' }
	)
	const { result } = await new Response(child.stdout).json()
	const failed =
		result.req1xx +
		result.req3xx +
		result.req4xx +
		result.req5xx +
		result.others
	if (failed || !result.req2xx)
		throw new Error(`${failed} non-2xx responses on ${scenario}`)

	return {
		rps: Math.round(result.rps.mean),
		requests: result.req2xx as number,
		p50Ms: result.latency.percentiles['50'] / 1000,
		p99Ms: result.latency.percentiles['99'] / 1000
	}
}

export const save = (name: string, data: unknown) =>
	writeFileSync(
		`${root}/results/${name}.json`,
		JSON.stringify(
			{
				date: new Date().toISOString().slice(0, 10),
				bun: Bun.version,
				platform: `${process.platform}/${process.arch}`,
				cpu: cpus()[0]?.model,
				cores: cpus().length,
				hyperCommit,
				connections,
				...(data as object)
			},
			null,
			'\t'
		) + '\n'
	)
