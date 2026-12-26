// What does Hyper's load worker report when the server misbehaves under load?
import { hyperLoad, save, scenarios, table } from './lib'

const encoder = new TextEncoder()
const raw = scenarios.json.raw
const seconds = 2

// Every server first answers with normal 200s: one for the runner's one-off
// verifyEndpoints() check and, unless stated otherwise, one for the worker's probe.
const errorServer = (body: string, healthyRequests = 2) => {
	const sent = { ok: 0, failed: 0 }
	const server = Bun.serve({
		port: 0,
		hostname: '127.0.0.1',
		fetch() {
			if (sent.ok < healthyRequests) {
				sent.ok++
				return Response.json({ message: 'Hello, World!' })
			}
			sent.failed++
			return new Response(body, { status: 500 })
		}
	})
	return { port: server.port!, sent, stop: () => server.stop(true) }
}

const socketServer = (dropped: number) => {
	const sent = { ok: 0, failed: 0 }
	const ok = encoder.encode(
		'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 27\r\n\r\n{"message":"Hello, World!"}'
	)
	let opened = 0
	const server = Bun.listen<{ dropAt: number }>({
		port: 0,
		hostname: '127.0.0.1',
		socket: {
			open(socket) {
				const isLoad = ++opened > 2
				socket.data = {
					dropAt:
						isLoad && opened % 10 < dropped * 10
							? performance.now() + 50
							: Infinity
				}
			},
			data(socket) {
				if (performance.now() > socket.data.dropAt) {
					sent.failed++
					socket.terminate()
					return
				}
				sent.ok++
				socket.write(ok)
			}
		}
	})
	return { port: server.port, sent, stop: () => server.stop(true) }
}

const cases = {
	'Healthy server': () => socketServer(0),
	'Every response is a 500': () => errorServer('Internal Server Error'),
	'Every response is a 500 with an empty body': () => errorServer(''),
	'Every response is a 500, probe included': () =>
		errorServer('Internal Server Error', 1),
	'90% of connections dropped after 50 ms': () => socketServer(0.9)
}

const results = []
for (const [name, create] of Object.entries(cases)) {
	const server = create()
	const check = await fetch(`http://127.0.0.1:${server.port}/json`)
	if (check.status !== 200) throw new Error('check failed')
	await check.text()

	const load = await hyperLoad({
		port: server.port,
		raw,
		workers: 1,
		durationMs: seconds * 1000,
		warmupMs: 0
	})
	server.stop()
	results.push({ name, sent: { ...server.sent }, ...load })
}

save(process.env.HYPER_RUNNER ? 'counting-patched' : 'counting', { seconds, results })
console.log(process.env.HYPER_RUNNER ? 'patched runner\n' : 'published runner\n')
console.log(
	table(
		['Server behaviour', '200s sent', 'Failures sent', 'Reported completed', 'Reported req/s', 'Exit code', 'stderr'],
		results.map((r) => [
			r.name,
			r.sent.ok,
			r.sent.failed,
			r.completed,
			r.rps,
			r.exitCode,
			r.stderr || '(empty)'
		])
	)
)
