// Same app as the "hyper-aot" target in Hyper's tools/bench-techempower.ts
import {
	app,
	route,
	MINIMAL_SECURITY
} from '../../.work/hyper/packages/core/src/index.ts'

const api = app({
	security: MINIMAL_SECURITY,
	routes: [
		route.get('/plaintext').handle(() => 'Hello, World!'),
		route.get('/json').handle(() => ({ message: 'Hello, World!' })),
		route.get('/users/:id').handle(({ params, query }) => ({
			id: params.id,
			name: (query as Record<string, string>).name
		})),
		route.post('/users').handle(({ body }) => {
			const b = body as { name?: string; role?: string }
			return { ok: true, name: b.name, role: b.role }
		})
	]
})

const server = Bun.serve({
	port: Number(process.env.PORT ?? 0),
	hostname: '127.0.0.1',
	routes: api.routes,
	fetch: api.fetch
})
console.log('READY:' + server.port)
