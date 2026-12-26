// Startup time and memory of Elysia with schemas. "aot-control" is a copy of
// "aot-plain": any difference between those two is noise.
// Total RSS includes file pages of the binary, which vary even between copies.
import { readFileSync } from 'node:fs'
import { bin, median, save, shuffle, table } from './lib'

const rounds = Number(process.env.ROUNDS ?? 20)
const variants = {
	'jit-plain': 'Bun JIT',
	'jit-plugin': 'Bun JIT + plugin',
	'aot-plain': 'Bun AOT',
	'aot-control': 'Bun AOT, identical copy',
	'aot-plugin': 'Bun AOT + plugin'
} as const
const names = Object.keys(variants)
const counts = [25, 1000]
const metrics = {
	firstMs: 'Start to first response, ms',
	allMs: 'Start to every route answered, ms',
	privateMb: 'Private memory after that, MB',
	rssMb: 'Total RSS after that, MB'
} as const
type Metric = keyof typeof metrics
type Row = { round: number; routes: number; variant: string } & Record<Metric, number>

const start = async (routes: number, variant: string) => {
	const began = performance.now()
	const child = Bun.spawn([`${bin}/routes-${routes}-${variant}`], {
		env: { ...process.env, NODE_ENV: 'production', PORT: '0' },
		stdout: 'pipe',
		stderr: 'inherit'
	})
	const { value } = await child.stdout.getReader().read()
	const port = /READY:(\d+)/.exec(new TextDecoder().decode(value))![1]

	const call = async (i: number) => {
		const response = await fetch(`http://127.0.0.1:${port}/r${i}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: `{"name${i}":"Ada","age${i}":5000,"email${i}":"a@b.c","admin${i}":true,"tags${i}":["x"]}`
		})
		const text = await response.text()
		if (response.status !== 200 || text !== 'Ada')
			throw new Error(`/r${i} on ${variant}: ${response.status} ${text}`)
	}
	await call(0)
	const firstMs = performance.now() - began
	for (let i = 1; i < routes; i++) await call(i)
	const allMs = performance.now() - began

	const status = readFileSync(`/proc/${child.pid}/status`, 'utf8')
	const mb = (key: string) =>
		Number(new RegExp(`${key}:\\s+(\\d+)`).exec(status)![1]) / 1024
	const result = { firstMs, allMs, privateMb: mb('RssAnon'), rssMb: mb('VmRSS') }
	child.kill()
	await child.exited
	return result
}

// Fills the file cache and warms up the client
for (const routes of counts) for (const variant of names) await start(routes, variant)

const rows: Row[] = []
for (let round = 0; round < rounds; round++)
	for (const routes of shuffle(counts))
		for (const variant of shuffle(names))
			rows.push({ round, routes, variant, ...(await start(routes, variant)) })
save('schema-startup', { rounds, rows })

for (const routes of counts) {
	const cell = (variant: string, metric: Metric) => {
		const values = rows
			.filter((r) => r.routes === routes && r.variant === variant)
			.map((r) => r[metric])
		return `${median(values).toFixed(1)} (${Math.min(...values).toFixed(1)}-${Math.max(...values).toFixed(1)})`
	}
	console.log(`\n${routes} routes, each with its own 5-field schema\n`)
	console.log(
		table(
			['Build', ...Object.values(metrics)],
			names.map((variant) => [
				variants[variant as keyof typeof variants],
				...(Object.keys(metrics) as Metric[]).map((metric) => cell(variant, metric))
			])
		)
	)
}
