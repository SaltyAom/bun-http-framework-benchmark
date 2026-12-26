// Throughput of Elysia with schemas: Bun's JIT or AOT compiler, each with and
// without Elysia's AOT plugin. Paired by round, in shuffled order.
// "aot-control" is a copy of "aot-plain": its difference is noise.
import { bombard, save, scenarios, shuffle, startServer, summary, table, type Scenario } from './lib'

const rounds = 8
const t95 = 2.365 // Student's t, 7 degrees of freedom
const variants = {
	'jit-plain': 'Bun JIT',
	'jit-plugin': 'Bun JIT + plugin',
	'aot-plain': 'Bun AOT',
	'aot-control': 'Bun AOT, identical copy',
	'aot-plugin': 'Bun AOT + plugin'
}
const names = Object.keys(variants)
const tests = Object.keys(scenarios) as Scenario[]
const rows: { round: number; variant: string; test: Scenario; rps: number }[] = []

for (let round = 0; round < rounds; round++)
	for (const variant of shuffle(names)) {
		const server = await startServer(`schema-${variant}`)
		await bombard(server.port, 'post', 1)
		for (const test of shuffle(tests))
			rows.push({ round, variant, test, rps: (await bombard(server.port, test, 1)).rps })
		await server.stop()
	}
save('schema', { rounds, seconds: 1, rows })

const values = (variant: string, test: string) =>
	rows.filter((r) => r.variant === variant && r.test === test).map((r) => r.rps)
console.log(
	table(
		['Build', ...tests],
		Object.entries(variants).map(([variant, label]) => [
			label,
			...tests.map((test) => summary(values(variant, test)))
		])
	)
)

const percent = (log: number) => `${((Math.exp(log) - 1) * 100).toFixed(1)}%`
const compare = (variant: string, base: string, test: string) => {
	const from = values(base, test)
	const diffs = values(variant, test).map((rps, i) => Math.log(rps / from[i]!))
	const mean = diffs.reduce((a, b) => a + b) / rounds
	const deviation = Math.sqrt(
		diffs.reduce((sum, d) => sum + (d - mean) ** 2, 0) / (rounds - 1)
	)
	const margin = (t95 * deviation) / Math.sqrt(rounds)
	return `${percent(mean)} (${percent(mean - margin)} to ${percent(mean + margin)})`
}
console.log(
	'\n' +
		table(
			['Difference (95% confidence interval)', ...tests],
			[
				['Plugin, with Bun JIT', 'jit-plugin', 'jit-plain'],
				['Plugin, with Bun AOT', 'aot-plugin', 'aot-plain'],
				['Bun AOT instead of JIT, no plugin', 'aot-plain', 'jit-plain'],
				['Bun AOT + plugin vs plain Bun JIT', 'aot-plugin', 'jit-plain'],
				['Identical copy (noise)', 'aot-control', 'aot-plain']
			].map(([label, variant, base]) => [
				label!,
				...tests.map((test) => compare(variant!, base!, test))
			])
		)
)
