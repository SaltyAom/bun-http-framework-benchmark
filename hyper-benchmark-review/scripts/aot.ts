// Is Elysia faster or slower with its AOT plugin? Paired by round, in shuffled
// order. "control" is a copy of the published binary: its result is pure noise.
import { copyFileSync } from 'node:fs'
import { bin, bombard, save, scenarios, shuffle, startServer, table, type Scenario } from './lib'

const base = 'elysia-published'
const control = 'elysia-control'
const aot = 'elysia-aot'
const rounds = 12
const t95 = 2.201 // Student's t, 11 degrees of freedom
const tests = Object.keys(scenarios) as Scenario[]
const rows: { round: number; target: string; test: Scenario; rps: number }[] = []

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

const rps = (round: number, target: string, test: string) =>
	rows.find((r) => r.round === round && r.target === target && r.test === test)!.rps
const percent = (log: number) => `${((Math.exp(log) - 1) * 100).toFixed(1)}%`
const compare = (target: string, test: string) => {
	const diffs = Array.from({ length: rounds }, (_, round) =>
		Math.log(rps(round, target, test) / rps(round, base, test))
	)
	const mean = diffs.reduce((a, b) => a + b) / rounds
	const deviation = Math.sqrt(
		diffs.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (rounds - 1)
	)
	const margin = (t95 * deviation) / Math.sqrt(rounds)
	return `${percent(mean)} (${percent(mean - margin)} to ${percent(mean + margin)})`
}
console.log(
	table(
		['Test', 'Identical copy (noise)', 'With the AOT plugin'],
		tests.map((test) => [test, compare(control, test), compare(aot, test)])
	)
)
