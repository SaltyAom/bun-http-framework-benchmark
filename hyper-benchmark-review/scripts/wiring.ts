// Elysia 1.4.34 through .listen() vs Bun.serve({ fetch: app.fetch }),
// which is how Hyper's tools/bench-suite.ts wires it.
import { bombard, median, save, scenarios, shuffle, startServer, summary, table, type Scenario } from './lib'

const targets = ['elysia1-listen', 'elysia1-fetch']
const rounds = Number(process.env.ROUNDS ?? 5)
const tests = Object.keys(scenarios) as Scenario[]
const rows: { target: string; test: Scenario; rps: number }[] = []

for (let round = 0; round < rounds; round++)
	for (const target of shuffle(targets)) {
		const server = await startServer(target)
		await bombard(server.port, 'json', 1)
		for (const test of shuffle(tests))
			rows.push({ target, test, rps: (await bombard(server.port, test, 1)).rps })
		await server.stop()
	}

save('wiring', { rounds, seconds: 1, rows })
const pick = (target: string, test: string) =>
	rows.filter((r) => r.target === target && r.test === test).map((r) => r.rps)
console.log(
	table(
		['Test', '.listen()', 'Bun.serve({ fetch })', 'Change'],
		tests.map((test) => {
			const [listen, viaFetch] = targets.map((t) => pick(t, test)) as [number[], number[]]
			return [
				test,
				summary(listen),
				summary(viaFetch),
				`${((median(viaFetch) / median(listen) - 1) * 100).toFixed(0)}%`
			]
		})
	)
)
