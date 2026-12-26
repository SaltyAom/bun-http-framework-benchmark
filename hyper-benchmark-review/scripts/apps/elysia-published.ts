// Same app as the "elysia-v2" target in Hyper's tools/bench-techempower.ts
import { Elysia } from 'elysia'

const server = new Elysia()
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
	.listen({ port: Number(process.env.PORT ?? 0), hostname: '127.0.0.1' })
console.log('READY:' + server.server!.port)
