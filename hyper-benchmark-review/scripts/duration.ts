// 2-second runs vs 30-second runs, everything else as in Hyper's published run:
// their load worker, 2 load processes, 64 connections, 1.2 s warmup.
// Each pass uses a fresh server process. Pass order is shuffled.
import { hyperLoad, median, save, scenarios, shuffle, startServer, summary, table } from './lib'

const targets = ['hyper-minimal', 'hyper-default', 'elysia-published']
const tests = { plaintext: 16, json: 1, post: 1 } as const
const longRun = Number(process.env.LONG_SECONDS ?? 30)
const passes = {
	2: Number(process.env.SHORT ?? 8),
	[longRun]: Number(process.env.LONG ?? 3)
}

type Row = { seconds: number; target: string; test: keyof typeof tests; rps: number }
const rows: Row[] = []

const queue = shuffle(
	Object.entries(passes).flatMap(([seconds, count]) =>
		Array.from({ length: count }, () =>
			targets.map((target) => ({ seconds: Number(seconds), target }))
		).flat()
	)
)

for (const [index, { seconds, target }] of queue.entries()) {
	const server = await startServer(target)
	for (const [test, pipeline] of Object.entries(tests) as [keyof typeof tests, number][]) {
		const { rps } = await hyperLoad({
			port: server.port,
			raw: scenarios[test].raw,
			pipeline,
			durationMs: seconds * 1000
		})
		rows.push({ seconds, target, test, rps })
		await Bun.sleep(250)
	}
	await server.stop()
	save('duration', { passes, tests, rows })
	console.error(`${index + 1}/${queue.length} ${target} ${seconds}s`)
}

const pick = (seconds: number, target: string, test: string) =>
	rows
		.filter((r) => r.seconds === seconds && r.target === target && r.test === test)
		.map((r) => r.rps)

for (const test of Object.keys(tests)) {
	console.log(`\n${test}\n`)
	console.log(
		table(
			['Server', '2 s, median (min-max)', `${longRun} s, median (min-max)`, 'Median change', '2 s spread', `${longRun} s spread`],
			targets.map((target) => {
				const short = pick(2, target, test)
				const long = pick(longRun, target, test)
				const spread = (v: number[]) =>
					`${(((Math.max(...v) - Math.min(...v)) / median(v)) * 100).toFixed(0)}%`
				return [
					target,
					summary(short),
					summary(long),
					`${((median(long) / median(short) - 1) * 100).toFixed(1)}%`,
					spread(short),
					spread(long)
				]
			})
		)
	)
}

console.log('\nHow often a single run puts hyper-minimal ahead of elysia-published\n')
console.log(
	table(
		['Test', '2 s runs', `${longRun} s runs`],
		Object.keys(tests).map((test) => [
			test,
			...[2, longRun].map((seconds) => {
				const a = pick(seconds, 'hyper-minimal', test)
				const b = pick(seconds, 'elysia-published', test)
				return `${a.flatMap((x) => b.filter((y) => x > y)).length} of ${a.length * b.length} pairs`
			})
		])
	)
)
