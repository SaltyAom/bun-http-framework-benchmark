// Same routes, but exports the instance because the AOT plugin needs it
import { Elysia } from 'elysia'

export const app = new Elysia()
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

if (import.meta.main) {
	app.listen({ port: Number(process.env.PORT ?? 0), hostname: '127.0.0.1' })
	console.log('READY:' + app.server!.port)
}
