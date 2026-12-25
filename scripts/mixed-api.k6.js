import { SharedArray } from 'k6/data'
import exec from 'k6/execution'
import http from 'k6/http'
import { Counter, Trend } from 'k6/metrics'
import { extraRoutes } from '../src/extra-routes.mjs'

const rate = Number(__ENV.BENCH_RATE)
const origin = 'http://127.0.0.1:3000'
const latency = new Trend('api_latency', true)
const completed = new Counter('api_completed')
const failed = new Counter('api_failed')
const timedOut = new Counter('api_timeouts')

export const options = {
	summaryTrendStats: ['p(50)', 'p(95)', 'p(99)'],
	maxRedirects: 0,
	scenarios: {
		api: {
			executor: 'constant-arrival-rate',
			rate,
			timeUnit: '1s',
			duration: `${__ENV.BENCH_SECONDS}s`,
			preAllocatedVUs: Math.max(16, Math.ceil(rate * 0.05)),
			gracefulStop: '3s'
		}
	}
}

const bodyText = 'Example API request with structured data. '.repeat(48)
const payloads = new SharedArray('payloads', () =>
	Array.from({ length: 64 }, (_, id) =>
		JSON.stringify({ id, event: { action: 'update', active: id % 2 === 0, text: bodyText } })
	)
)
const routes = new SharedArray('routes', () =>
	extraRoutes.map((route) =>
		route.replace(':locale', 'en').replace(/:[^/]+/g, '42')
	)
)
const expected2xx = http.expectedStatuses({ min: 200, max: 299 })
const expected404 = http.expectedStatuses(404)
const queryParams = { timeout: '2s', tags: { name: 'GET /id/:id' } }
const jsonParams = {
	timeout: '2s',
	headers: { 'Content-Type': 'application/json' },
	tags: { name: 'POST /json' }
}
const readParams = { timeout: '2s', tags: { name: 'GET background route' } }
const writeParams = { timeout: '2s', tags: { name: 'POST background route' } }
const pingParams = { timeout: '2s', tags: { name: 'GET /' } }
const missingParams = {
	timeout: '2s',
	responseCallback: expected404,
	tags: { name: 'GET missing route' }
}

export default function () {
	const index = exec.scenario.iterationInTest
	// Spread the workload mix throughout each block of 100 requests.
	const requestType = (index * 37) % 100
	let response
	let correct

	if (requestType < 45) {
		const id = index % 1009
		const name = `user-${index % 509}`
		response = http.get(`${origin}/id/${id}?view=summary&name=${name}&page=1`, queryParams)
		correct = response.body === `${id} ${name}` &&
			response.headers['X-Powered-By'] === 'benchmark'
	} else if (requestType < 70) {
		const id = index % payloads.length
		response = http.post(`${origin}/json`, payloads[id], jsonParams)
		try {
			const body = response.json()
			correct = body?.id === id && body.event?.action === 'update' &&
				body.event.active === (id % 2 === 0) && body.event.text === bodyText
		} catch {
			correct = false
		}
	} else if (requestType < 85) {
		response = http.get(origin + routes[index % routes.length], readParams)
		correct = response.body === 'ok'
	} else if (requestType < 90) {
		response = http.post(origin + routes[index % routes.length] + '/submit', null, writeParams)
		correct = response.body === 'ok'
	} else if (requestType < 95) {
		response = http.get(origin + '/', pingParams)
		correct = response.body === 'Hi'
	} else {
		response = http.get(origin + '/benchmark-missing', missingParams)
		correct = response.status === 404
	}

	const statusMatches = requestType >= 95 || (response.status >= 200 && response.status < 300)
	latency.add(response.timings.blocked + response.timings.duration)
	completed.add(1)
	failed.add(correct && statusMatches ? 0 : 1)
	timedOut.add(response.error_code === 1050 || response.error_code === 1211 ? 1 : 0)
}

http.setResponseCallback(expected2xx)

export function handleSummary(data) {
	const metrics = data.metrics
	const counter = (name) => metrics[name]?.values.count ?? 0
	const timing = metrics.api_latency?.values
	return {
		stdout: JSON.stringify({
			completed: counter('api_completed'),
			failed: counter('api_failed'),
			timedOut: counter('api_timeouts'),
			dropped: counter('dropped_iterations'),
			p50: timing?.['p(50)'] ?? null,
			p95: timing?.['p(95)'] ?? null,
			p99: timing?.['p(99)'] ?? null
		})
	}
}
