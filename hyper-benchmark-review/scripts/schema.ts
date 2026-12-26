// Throughput of Elysia with schemas: Bun's JIT or AOT compiler, each with and
// without Elysia's AOT plugin. Paired by round, in shuffled order.
// "aot-control" is a copy of "aot-plain": its difference is noise.
import { bombard, change, save, scenarios, shuffle, startServer, summary, table, type Scenario } from './lib'

const rounds = Number(process.env.ROUNDS ?? 8)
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
				...tests.map((test) => change(values(base!, test), values(variant!, test)))
			])
		)
)
