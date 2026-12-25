import { expect, it } from 'bun:test'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { startPreview } from '../scripts/view-results'

it('serves the viewer and current results without exposing other repository files', async () => {
	const server = startPreview(0)
	const fixtureName = `.preview-${crypto.randomUUID()}.md`
	const fixturePath = resolve(import.meta.dir, '../results', fixtureName)
	const get = (path: string) => fetch(new URL(path, server.url))

	try {
		const html = await get('/visual/')
		expect(html.status).toBe(200)
		expect(html.headers.get('content-type')).toContain('text/html')
		expect(await html.text()).toBe(
			await Bun.file(resolve(import.meta.dir, '../visual/index.html')).text()
		)

		const script = await get('/visual/visualization.mjs')
		expect(script.status).toBe(200)
		expect(script.headers.get('content-type')).toContain('javascript')
		expect(await script.text()).toBe(
			await Bun.file(resolve(import.meta.dir, '../visual/visualization.mjs')).text()
		)

		const logo = await get('/visual/logos/bun.png')
		expect(logo.status).toBe(200)
		expect(logo.headers.get('content-type')).toContain('image/png')
		expect(await logo.arrayBuffer()).toEqual(
			await Bun.file(resolve(import.meta.dir, '../visual/logos/bun.png')).arrayBuffer()
		)

		const results = await get('/results/results.md')
		expect(results.status).toBe(200)
		expect(await results.text()).toBe(
			await Bun.file(resolve(import.meta.dir, '../results/results.md')).text()
		)

		await Bun.write(fixturePath, 'first run')
		expect(await (await get(`/results/${fixtureName}`)).text()).toBe('first run')
		await Bun.write(fixturePath, 'updated run')
		expect(await (await get(`/results/${fixtureName}`)).text()).toBe('updated run')

		for (const path of [
			'/visual/missing.html',
			'/package.json',
			'/visual/%2e%2e/package.json',
			'/visual/%2e%2e%2fpackage.json',
			'/results/%2e%2e%2fpackage.json'
		])
			expect((await get(path)).status).toBe(404)
	} finally {
		server.stop(true)
		rmSync(fixturePath, { force: true })
	}
})
