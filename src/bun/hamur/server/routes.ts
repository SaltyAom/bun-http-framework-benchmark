import { defineHandler } from 'hamur/server'

export const background = defineHandler({
	method: 'GET',
	route: '/background',
	raw: true,
	handler: () => new Response('ok')
})

export const ping = defineHandler({
	method: 'GET',
	route: '/',
	raw: true,
	handler: () => new Response('Hi')
})

export const query = defineHandler({
	method: 'GET',
	route: '/id/:id',
	raw: true,
	handler({ id, name = '' }: { id: string; name?: string }) {
		return new Response(`${id} ${name}`, {
			headers: { 'X-Powered-By': 'benchmark' }
		})
	}
})

export const body = defineHandler({
	method: 'POST',
	route: '/json',
	raw: true,
	async handler(_, { event }) {
		return Response.json(await event.request.json())
	}
})

export const video = defineHandler({
	method: 'GET',
	route: '/video',
	raw: true,
	handler: () => new Response(Bun.file('public/kyuukurarin.mp4'))
})
