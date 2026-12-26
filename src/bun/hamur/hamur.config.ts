import { defineConfig } from 'hamur'
import { extraRoutes } from '../../extra-routes.mjs'

export default defineConfig(() => ({
	framework: 'html',
	server: { securityHeaders: false },
	hooks: {
		'server:extend'(routes) {
			// Expand one literal handler route into the shared background routes.
			const index = routes.findIndex((route) => route.path === '/background')
			if (index === -1) throw new Error('Missing background handler')
			const [background] = routes.splice(index, 1)
			routes.unshift(
				...extraRoutes.flatMap((path) => [
					{ ...background, path, method: 'GET' },
					{ ...background, path: `${path}/submit`, method: 'POST' }
				])
			)
		}
	}
}))
