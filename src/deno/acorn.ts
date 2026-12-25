import { Router } from '@oak/acorn'
import { extraRoutes } from '../extra-routes.mjs'

const app = new Router()
for (const route of extraRoutes) {
	app.get(route, () => new Response('ok'))
	app.post(`${route}/submit`, () => new Response('ok'))
}

app.get('/', () => new Response('Hi'))
app.get('/video', async () =>
	new Response((await Deno.open('public/kyuukurarin.mp4')).readable, {
		headers: { 'content-type': 'video/mp4' }
	})
)
app.get('/id/:id', async (ctx) => {
	return new Response(`${ctx.params.id} ${(await ctx.queryParams())?.name ?? ''}`, {
		headers: {
			'x-powered-by': 'benchmark'
		}
	})
})
app.post('/json', (ctx) => ctx.body())

// Use Deno's HTTP server so Acorn's Fetch responses retain their status codes.
const executionContext = {
	waitUntil(promise: Promise<unknown>) {
		void promise.catch(console.error)
	},
	passThroughOnException() {}
}
Deno.serve({ port: 3000 }, (request) => app.fetch(request, {}, executionContext))
