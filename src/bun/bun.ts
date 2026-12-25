import { extraRoutes } from '../extra-routes.mjs'

const video = Bun.file('public/kyuukurarin.mp4', { type: 'video/mp4' })
const queryHeaders = { 'X-Powered-By': 'benchmark' }
const notFound = new Response(null, { status: 404 })

const backgroundRoutes: Record<string, { GET: Response } | { POST: Response }> =
	Object.fromEntries(
		extraRoutes.flatMap((path) => [
			[path, { GET: new Response('ok') }],
			[`${path}/submit`, { POST: new Response('ok') }]
		])
	)

Bun.serve({
	port: 3000,
	routes: {
		...backgroundRoutes,
		'/': { GET: new Response('Hi') },
		'/id/:id': {
			GET(request: Bun.BunRequest<'/id/:id'>) {
				const url = new URL(request.url)
				const name = url.searchParams.get('name') ?? ''

				return new Response(`${request.params.id} ${name}`, {
					headers: queryHeaders
				})
			}
		},
		'/json': {
			async POST(request) {
				return Response.json(await request.json())
			}
		},
		'/video': {
			GET() {
				return new Response(video)
			}
		}
	},
	fetch() {
		return notFound
	}
})
