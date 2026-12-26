// Same routes, wired the way Hyper's tools/bench-suite.ts wires Elysia:
// Bun.serve({ fetch }) instead of .listen()
import { Elysia } from 'elysia'

const app = new Elysia()
	.get('/plaintext', () => 'Hello, World!')
	.get('/json', () => ({ message: 'Hello, World!' }))
	.get('/users/:id', ({ params, query }) => ({
		id: params.id,
		name: query.name
	}))
	.post('/users', ({ body }) => {
		const b = body as { name?: string; role?: string }
		return { ok: true, name: b.name, role: b.role }
	})

const server = Bun.serve({
	port: Number(process.env.PORT ?? 0),
	hostname: '127.0.0.1',
	fetch: app.fetch
})
console.log('READY:' + server.port)
