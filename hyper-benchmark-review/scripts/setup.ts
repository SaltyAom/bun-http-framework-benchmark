// Clones Hyper at the reviewed commit, installs pinned Elysia versions and
// compiles every server into .work/bin. Needs Bun 1.5.0 and git.
import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { bin, bombardier, bun, hyperCommit, hyperDir, root, work } from './lib'

const elysiaVersions = { v1: '1.4.34', v2: '2.0.0-rc.13' }
const apps = `${import.meta.dir}/apps`

const run = async (cmd: string[], cwd = work) => {
	const child = Bun.spawn(cmd, { cwd, stdout: 'pipe', stderr: 'pipe' })
	const [out, err] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text()
	])
	if ((await child.exited) !== 0)
		throw new Error(`${cmd.join(' ')} failed:\n${out}\n${err}`)
	return out.trim()
}

if (!Bun.version.startsWith('1.5.'))
	console.warn(`Published run used Bun 1.5.0, this is ${Bun.version}`)

// Official release binaries of bombardier 1.2.6, with their SHA-256
const bombardierHashes: Record<string, string> = {
	'darwin-arm64': '8b2695638ca954f6c0bc68fd077c96141f8386b32c4c1463920cd45ef05133fd',
	'darwin-amd64': 'b44670aed10a7261572486aff1442d7434a5f4f82fb2561b189b95ff134222a6',
	'linux-arm64': '3064a2c7639b8f4c682895cbd8f7791c272200066d68837591e3204988cd6190',
	'linux-amd64': 'c29be68fb6711434d50d8c25bc5ce08d33d8265871e6e1a518b3775e530fbb9b'
}
if (!process.env.BOMBARDIER && !existsSync(bombardier)) {
	const platform = `${process.platform}-${process.arch === 'x64' ? 'amd64' : process.arch}`
	const expected = bombardierHashes[platform]
	if (!expected) throw new Error(`Unsupported platform: ${platform}`)
	const response = await fetch(
		`https://github.com/codesenberg/bombardier/releases/download/v1.2.6/bombardier-${platform}`
	)
	if (!response.ok) throw new Error(`bombardier download failed: ${response.status}`)
	const file = await response.bytes()
	if (new Bun.CryptoHasher('sha256').update(file).digest('hex') !== expected)
		throw new Error('bombardier download has the wrong checksum')
	mkdirSync(`${work}/tools`, { recursive: true })
	writeFileSync(bombardier, file)
	chmodSync(bombardier, 0o755)
}
await run([bombardier, '--version'], '.')

rmSync(bin, { recursive: true, force: true })
mkdirSync(bin, { recursive: true })
if (!existsSync(hyperDir))
	await run(['git', 'clone', 'https://github.com/pontusab/hyper', hyperDir])
await run(['git', 'checkout', '--quiet', hyperCommit], hyperDir)

// A second copy with the fixes applied, for scripts/counting.ts
const fixed = `${work}/hyper-fixed`
if (!existsSync(fixed)) {
	await run(['git', 'clone', '--quiet', hyperDir, fixed])
	const fixes = [...new Bun.Glob('*.patch').scanSync(`${root}/fixes`)].sort()
	await run(['git', 'apply', ...fixes.map((file) => `${root}/fixes/${file}`)], fixed)
}

const compile = [bun, 'compile', '--production', '--trim']

// Same flags as Hyper's runner
for (const name of ['hyper-minimal', 'hyper-default'])
	await run([
		...compile,
		`--tsconfig-override=${hyperDir}/tsconfig.base.json`,
		`--outfile=${bin}/${name}`,
		`${apps}/${name}.ts`
	])

for (const [major, version] of Object.entries(elysiaVersions)) {
	const dir = `${work}/elysia-${major}`
	mkdirSync(dir, { recursive: true })
	writeFileSync(
		`${dir}/package.json`,
		JSON.stringify({ private: true, dependencies: { elysia: version } })
	)
	await run([bun, 'install', '--no-progress'], dir)
	for (const app of ['elysia-published', 'elysia-aot', 'elysia-fetch'])
		copyFileSync(`${apps}/${app}.ts`, `${dir}/${app}.ts`)
}

const v1 = `${work}/elysia-v1`
const v2 = `${work}/elysia-v2`

// Same command as Hyper's runner
await run([...compile, `--outfile=${bin}/elysia-published`, 'elysia-published.ts'], v2)
await run([...compile, `--outfile=${bin}/elysia1-listen`, 'elysia-published.ts'], v1)
await run([...compile, `--outfile=${bin}/elysia1-fetch`, 'elysia-fetch.ts'], v1)

// Recipe from the Elysia 2 deploy docs ("Compile to binary", with trim)
writeFileSync(
	`${v2}/build.ts`,
	`import { aot } from 'elysia/plugin/aot/bun'
const result = await Bun.build({
	entrypoints: ['elysia-aot.ts'],
	compile: { outfile: ${JSON.stringify(`${bin}/elysia-aot`)}, aot: true, trim: true },
	minify: { whitespace: true, syntax: true },
	target: 'bun',
	plugins: [aot('elysia-aot.ts', { target: 'bun' })]
})
process.exit(result.success ? 0 : 1)
`
)
await run([bun, 'build.ts'], v2)

// Hello-world bundle size, measured like Hyper's runner (bun build --minify)
writeFileSync(
	`${v2}/hello.ts`,
	`import { Elysia } from 'elysia'\nexport default new Elysia().get('/', () => 'Hello, World!')\n`
)
writeFileSync(
	`${v2}/hello-build.ts`,
	`import { aot } from 'elysia/plugin/aot/bun'
for (const [name, plugins] of [['plain', []], ['aot', [aot('hello.ts', { target: 'bun' })]]] as const) {
	const result = await Bun.build({ entrypoints: ['hello.ts'], minify: true, target: 'bun', plugins: [...plugins] })
	console.log(name, (result.outputs[0]!.size / 1024).toFixed(1) + ' KB')
}
process.exit(0)
`
)
console.log(`Elysia ${elysiaVersions.v2} hello-world bundle:`)
console.log(await run([bun, 'hello-build.ts'], v2))

for (const name of [
	'hyper-minimal',
	'hyper-default',
	'elysia-published',
	'elysia-aot',
	'elysia1-listen',
	'elysia1-fetch'
])
	console.log(`${name}: ${(statSync(`${bin}/${name}`).size / 1048576).toFixed(1)} MiB`)
