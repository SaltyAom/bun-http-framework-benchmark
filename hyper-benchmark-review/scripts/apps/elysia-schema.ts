// The four benchmark routes, with TypeBox schemas for input and response
import { Elysia, t } from 'elysia'

export const app = new Elysia()
	.get('/plaintext', { response: t.String() }, () => 'Hello, World!')
	.get('/json', { response: t.Object({ message: t.String() }) }, () => ({
		message: 'Hello, World!'
	}))
	.get(
		'/users/:id',
		{
			params: t.Object({ id: t.Number() }),
			query: t.Object({ name: t.String({ minLength: 1 }) }),
			response: t.Object({ id: t.Number(), name: t.String() })
		},
		({ params, query }) => ({ id: params.id, name: query.name })
	)
	.post(
		'/users',
		{
			body: t.Object({
				name: t.String({ minLength: 1 }),
				role: t.Union([t.Literal('admin'), t.Literal('user')])
			}),
			response: t.Object({
				ok: t.Boolean(),
				name: t.String(),
				role: t.String()
			})
		},
		({ body }) => ({ ok: true, name: body.name, role: body.role })
	)

if (import.meta.main) {
	app.listen({ port: Number(process.env.PORT ?? 0), hostname: '127.0.0.1' })
	console.log('READY:' + app.server!.port)
}
