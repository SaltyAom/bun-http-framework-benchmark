import { resolve } from 'node:path'

export const startPreview = (port = 8765) =>
	Bun.serve({
		hostname: '127.0.0.1',
		port,
		routes: {
			'/visual/*': { dir: resolve(import.meta.dir, '../visual') },
			'/results/*': { dir: resolve(import.meta.dir, '../results') }
		}
	})

if (import.meta.main) {
	const server = startPreview()
	console.log(`View results at ${server.url}visual/`)
}
