// Is Elysia faster or slower with its AOT plugin? Paired by round, in shuffled
// order. "control" is a copy of the published binary: its result is pure noise.
import { copyFileSync, rmSync } from 'node:fs'
import { bin, bombard, change, save, scenarios, shuffle, startServer, table, type Scenario } from './lib'

const base = 'elysia-published'
const control = 'elysia-control'
const aot = 'elysia-aot'
const rounds = Number(process.env.ROUNDS ?? 12)
const tests = Object.keys(scenarios) as Scenario[]
const rows: { round: number; target: string; test: Scenario; rps: number }[] = []

// macOS refuses to run a signed binary that was overwritten in place
rmSync(`${bin}/${control}`, { force: true })
copyFileSync(`${bin}/${base}`, `${bin}/${control}`)

for (let round = 0; round < rounds; round++)
	for (const target of shuffle([base, control, aot])) {
		const server = await startServer(target)
		await bombard(server.port, 'json', 1)
		for (const test of shuffle(tests))
			rows.push({ round, target, test, rps: (await bombard(server.port, test, 1)).rps })
		await server.stop()
	}
save('aot', { rounds, seconds: 1, rows })

const values = (target: string, test: string) =>
	rows.filter((r) => r.target === target && r.test === test).map((r) => r.rps)
const compare = (target: string, test: string) =>
	change(values(base, test), values(target, test))
console.log(
	table(
		['Test', 'Identical copy (noise)', 'With the AOT plugin'],
		tests.map((test) => [test, compare(control, test), compare(aot, test)])
	)
)
