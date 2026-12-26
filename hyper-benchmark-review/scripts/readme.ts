// Adds this machine's results to README.md, next to the published VM results.
// scripts/run.ts calls it after a full run. Pass --print to only show the text.
import { readFileSync, writeFileSync } from 'node:fs'
import { change, machine, median, resultsDir, root, summary, table } from './lib'

type Row = Record<string, string | number> & { rps: number }
type Results = { rows: Row[]; results: { name: string; rps: number; exitCode: number }[] }

const read = (dir: string, name: string): Results =>
	JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'))
const pick = (rows: Row[], filter: Record<string, string | number>) =>
	rows
		.filter((row) => Object.entries(filter).every(([key, value]) => row[key] === value))
		.map((row) => row.rps)

const tests = ['plaintext', 'json', 'params', 'post']
const testNames = ['Plaintext', 'JSON', 'Params + query', 'JSON POST']
const servers = {
	'hyper-minimal': 'Hyper, minimal mode',
	'hyper-default': 'Hyper, default mode',
	'elysia-aot': 'Elysia v2, AOT plugin',
	'elysia-published': 'Elysia v2, as Hyper builds it'
}
const percent = (ratio: number) => {
	const value = Math.round((ratio - 1) * 100)
	return `${value > 0 ? '+' : ''}${value}%`
}
const list = (values: string[]) => values.join(', ')

/** One value per claim, computed the same way for every machine */
const claims = (dir: string) => {
	const corrected = read(dir, 'corrected').rows
	const versus = (target: string, base: string) =>
		list(
			tests.map((test) => {
				const a = pick(corrected, { target, test })
				const b = pick(corrected, { target: base, test })
				const overlap = Math.min(...a) <= Math.max(...b) && Math.min(...b) <= Math.max(...a)
				return `${percent(median(a) / median(b))}${overlap ? '' : '*'}`
			})
		)

	const failing = read(dir, 'counting').results.find((r) => r.name === 'Every response is a 500')!

	const duration = read(dir, 'duration').rows
	const errors = duration
		.filter((row) => row.seconds === 2)
		.map((row) => {
			const long = pick(duration, { seconds: 30, target: row.target!, test: row.test! })
			return Math.abs(row.rps / median(long) - 1)
		})

	const client = read(dir, 'client').rows
	const clientGap = ['hyper-minimal', 'hyper-default', 'elysia-published'].map((target) =>
		percent(
			median(pick(client, { target, client: 'Hyper client, 2 processes (published setup)' })) /
				median(pick(client, { target, client: 'bombardier' }))
		)
	)

	const aot = read(dir, 'aot').rows
	const schema = read(dir, 'schema').rows
	const wiring = read(dir, 'wiring').rows
	const average = (before: number[], after: number[]) => change(before, after).split(' ')[0]!

	return {
		'[1](./01-optimistic-counting.md): score of a server that only returns 500s': `${Math.round(failing.rps / 1000)}k req/s, exit code ${failing.exitCode}`,
		'[2](./02-short-runs.md): single 2 s runs within 5% of the 30 s median': `${Math.round((errors.filter((e) => e <= 0.05).length / errors.length) * 100)}%, worst ${Math.round(Math.max(...errors) * 100)}% off`,
		'[4](./04-load-client.md): published load client vs bombardier (Hyper minimal, Hyper default, Elysia)': list(clientGap),
		'[6](./06-default-mode.md): Hyper default vs minimal': versus('hyper-default', 'hyper-minimal'),
		'Hyper minimal vs Elysia v2 with plugin': versus('hyper-minimal', 'elysia-aot'),
		'Hyper default vs Elysia v2 with plugin': versus('hyper-default', 'elysia-aot'),
		'[8](./08-elysia-aot-plugin.md): AOT plugin, no schemas': list(
			tests.map((test) =>
				average(pick(aot, { target: 'elysia-published', test }), pick(aot, { target: 'elysia-aot', test }))
			)
		),
		'[AOT plugin with schemas](./elysia-aot-with-schemas.md), Bun AOT': list(
			tests.map((test) =>
				average(pick(schema, { variant: 'aot-plain', test }), pick(schema, { variant: 'aot-plugin', test }))
			)
		),
		'[10](./10-bench-full-wiring.md): `bench:full` wiring vs `.listen()`': list(
			tests.map((test) =>
				percent(
					median(pick(wiring, { target: 'elysia1-fetch', test })) /
						median(pick(wiring, { target: 'elysia1-listen', test }))
				)
			)
		)
	}
}

const here = claims(resultsDir)
const vm = claims(`${root}/results`)
const system: Record<string, string> = JSON.parse(readFileSync(`${resultsDir}/system.json`, 'utf8'))
const corrected = read(resultsDir, 'corrected').rows

const [start, end] = [`<!-- results:${machine} -->`, `<!-- /results:${machine} -->`]
const section = `${start}
## Results on ${system.CPU}

${Object.entries(system)
	.map(([key, value]) => `${key}: ${value}`)
	.join(' · ')}

Same method as above. Median req/s (min-max).

${table(
	['Server', ...testNames],
	Object.entries(servers).map(([target, label]) => [
		label,
		...tests.map((test) => summary(pick(corrected, { target, test })))
	])
)}

The main claims, measured on both machines. Lists of four are plaintext, JSON, params, POST. An asterisk means that the ranges don't overlap, so the difference is larger than the noise.

${table(
	['Claim', 'Cloud VM', system.CPU!],
	Object.entries(here).map(([claim, value]) => [claim, vm[claim as keyof typeof vm], value])
)}

[Full report](./results/${machine}/report.md)
${end}`

if (process.argv.includes('--print')) console.log(section)
else {
	const file = `${root}/README.md`
	const readme = readFileSync(file, 'utf8')
	const from = readme.indexOf(start)
	const to = readme.indexOf(end)
	const next = readme.indexOf('## What the benchmark gets right')
	writeFileSync(
		file,
		from >= 0 && to > from
			? readme.slice(0, from) + section + readme.slice(to + end.length)
			: next >= 0
				? `${readme.slice(0, next)}${section}\n\n${readme.slice(next)}`
				: `${readme.trimEnd()}\n\n${section}\n`
	)
	console.log('Added the results to README.md')
}
