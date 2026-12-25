import { expect, test } from 'bun:test'
import { validateServer } from '../bench'
import { matchesExtraPostRoute, matchesExtraRoute } from '../src/extra-routes.mjs'

const video = Bun.file('public/kyuukurarin.mp4', { type: 'video/mp4' })

test.each([
	['valid responses', undefined, undefined],
	['successful response for an unknown route', 'missing', 'Expected 404'],
	['hardcoded query', 'query', 'Unexpected body'],
	['raw JSON echo', 'body', 'Echoed the raw request'],
	['partial video', 'video', 'Expected 200'],
	['missing background routes', 'background', 'Expected 2xx']
])('validates %s', async (_label, broken, error) => {
	const server = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		routes: {
			'/': { GET: new Response('Hi') },
			'/id/:id': {
				GET(request) {
					const name = new URL(request.url).searchParams.get('name') ?? ''
					return new Response(
						broken === 'query' ? '1 bun' : `${request.params.id} ${name}`,
						{ headers: { 'X-Powered-By': 'benchmark' } }
					)
				}
			},
			'/json': {
				async POST(request) {
					return broken === 'body'
						? new Response(await request.text(), {
							headers: { 'Content-Type': 'application/json' }
						})
						: Response.json(await request.json())
				}
			},
			'/video': {
				GET() {
					return new Response(video, { status: broken === 'video' ? 206 : 200 })
				}
			}
		},
		fetch(request) {
			const { pathname } = new URL(request.url)
			if (broken !== 'background' &&
				(request.method === 'GET' && matchesExtraRoute(pathname) ||
				request.method === 'POST' && matchesExtraPostRoute(pathname)))
				return new Response('ok')
			return new Response(null, { status: broken === 'missing' ? 200 : 404 })
		}
	})

	try {
		const result = validateServer(await fetch(server.url), server.url)
		if (error) await expect(result).rejects.toThrow(error)
		else await result
	} finally {
		await server.stop(true)
	}
})
