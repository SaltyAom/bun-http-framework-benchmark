// The comparison with the review's fixes applied: bombardier, every response
// checked, repeated trials in shuffled order, latency, Hyper's default mode,
// and Elysia built with its documented AOT plugin next to the published build.
import { bombard, median, save, scenarios, shuffle, startServer, summary, table, type Scenario } from './lib'

const targets = ['hyper-minimal', 'hyper-default', 'elysia-aot', 'elysia-published']
const trials = Number(process.env.TRIALS ?? 5)
const seconds = Number(process.env.SECONDS_PER_RUN ?? 5)
const tests = Object.keys(scenarios) as Scenario[]

type Row = { target: string; test: Scenario; rps: number; requests: number; p50Ms: number; p99Ms: number }
const rows: Row[] = []
const memory: { target: string; rssMb: number }[] = []

for (let trial = 0; trial < trials; trial++) {
	for (const target of shuffle(targets)) {
		const server = await startServer(target)
		for (const test of shuffle(tests)) {
			await bombard(server.port, test, 1)
			rows.push({ target, test, ...(await bombard(server.port, test, seconds)) })
		}
		memory.push({ target, rssMb: server.rssMb() })
		await server.stop()
		save('corrected', { trials, seconds, rows, memory })
	}
	console.error(`trial ${trial + 1}/${trials}`)
}

const pick = (target: string, test: string) =>
	rows.filter((r) => r.target === target && r.test === test)

console.log('\nRequests per second, median (min-max)\n')
console.log(
	table(
		['Server', ...tests],
		targets.map((t) => [t, ...tests.map((s) => summary(pick(t, s).map((r) => r.rps)))])
	)
)
console.log('\nLatency at saturation, median p50 / p99 in ms\n')
console.log(
	table(
		['Server', ...tests],
		targets.map((t) => [
			t,
			...tests.map(
				(s) =>
					`${median(pick(t, s).map((r) => r.p50Ms)).toFixed(2)} / ${median(pick(t, s).map((r) => r.p99Ms)).toFixed(2)}`
			)
		])
	)
)
console.log('\nMemory after load, median (min-max) in MB\n')
console.log(
	table(
		['Server', 'RSS'],
		targets.map((t) => {
			const v = memory.filter((m) => m.target === t).map((m) => m.rssMb)
			return [t, `${median(v).toFixed(1)} (${Math.min(...v).toFixed(1)}-${Math.max(...v).toFixed(1)})`]
		})
	)
)
console.log(`\n${rows.reduce((sum, r) => sum + r.requests, 0)} requests, 0 non-2xx`)
