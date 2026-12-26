// Builds the Elysia apps with schemas in four ways: Bun's JIT or Bun's AOT
// compiler, each with and without Elysia's AOT plugin. All other options are the
// same. Run scripts/setup.ts first.
import { copyFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { bin, bun, work } from './lib'

const dir = `${work}/elysia-v2`
copyFileSync(`${import.meta.dir}/apps/elysia-schema.ts`, `${dir}/schema.ts`)

/** An app with `count` POST routes, each with its own five-field schema */
const routes = (count: number) => {
	let code = `import { Elysia, t } from 'elysia'\nexport const app = new Elysia()\n`
	for (let i = 0; i < count; i++)
		code += `	.post('/r${i}', { body: t.Object({ name${i}: t.String({ minLength: 1 }), age${i}: t.Number({ minimum: ${i} }), email${i}: t.String(), admin${i}: t.Boolean(), tags${i}: t.Array(t.String()) }) }, ({ body }) => body.name${i})\n`
	return `${code}
if (import.meta.main) {
	app.listen({ port: Number(process.env.PORT ?? 0), hostname: '127.0.0.1' })
	console.log('READY:' + app.server!.port)
}
`
}
for (const count of [25, 1000])
	writeFileSync(`${dir}/routes-${count}.ts`, routes(count))

writeFileSync(
	`${dir}/build-schema.ts`,
	`import { aot } from 'elysia/plugin/aot/bun'
const [entry, mode, plugin, outfile] = process.argv.slice(2)
const options = () => ({
	entrypoints: [entry],
	target: 'bun',
	plugins: plugin === 'plugin' ? [aot(entry, { target: 'bun' })] : []
})
const bundle = await Bun.build({ ...options(), minify: true })
const binary = await Bun.build({
	...options(),
	compile: { outfile, aot: mode === 'aot', trim: true },
	minify: { whitespace: true, syntax: true }
})
if (!bundle.success || !binary.success) process.exit(1)
console.log((bundle.outputs[0].size / 1024).toFixed(1))
process.exit(0)
`
)

for (const app of ['schema', 'routes-25', 'routes-1000']) {
	for (const mode of ['jit', 'aot'])
		for (const plugin of ['plain', 'plugin']) {
			const name = `${app}-${mode}-${plugin}`
			rmSync(`${bin}/${name}`, { force: true })
			const child = Bun.spawn(
				[bun, 'build-schema.ts', `${app}.ts`, mode, plugin, `${bin}/${name}`],
				{ cwd: dir, stdout: 'pipe', stderr: 'inherit' }
			)
			const kb = (await new Response(child.stdout).text()).trim()
			if ((await child.exited) !== 0) throw new Error(`${name} failed`)
			const mib = statSync(`${bin}/${name}`).size / 1048576
			console.log(`${name}: bundle ${kb} KB, binary ${mib.toFixed(1)} MiB`)
		}
	// An identical file, to measure noise
	rmSync(`${bin}/${app}-aot-control`, { force: true })
	copyFileSync(`${bin}/${app}-aot-plain`, `${bin}/${app}-aot-control`)
}
