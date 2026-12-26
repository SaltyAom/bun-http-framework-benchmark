// Latency at the same offered load for every server. Unlike latency at
// saturation, this does not depend on how fast each server can go.
import { bombard, median, save, shuffle, startServer, table } from './lib'

const targets = ['hyper-minimal', 'hyper-default', 'elysia-aot']
const rate = Number(process.env.RATE ?? 50_000)
const rounds = Number(process.env.ROUNDS ?? 5)
const seconds = 3
const rows: { target: string; rps: number; p50Ms: number; p99Ms: number }[] = []

for (let round = 0; round < rounds; round++)
	for (const target of shuffle(targets)) {
		const server = await startServer(target)
		await bombard(server.port, 'json', 1)
		const { rps, p50Ms, p99Ms } = await bombard(server.port, 'json', seconds, rate)
		rows.push({ target, rps, p50Ms, p99Ms })
		await server.stop()
	}

save('latency', { rate, rounds, seconds, rows })
const pick = (target: string, key: 'rps' | 'p50Ms' | 'p99Ms') =>
	rows.filter((r) => r.target === target).map((r) => r[key])
const range = (v: number[]) =>
	`${median(v).toFixed(3)} (${Math.min(...v).toFixed(3)}-${Math.max(...v).toFixed(3)})`
console.log(
	table(
		[`GET /json at ${rate} req/s`, 'Achieved req/s', 'p50 ms', 'p99 ms'],
		targets.map((t) => [t, Math.round(median(pick(t, 'rps'))), range(pick(t, 'p50Ms')), range(pick(t, 'p99Ms'))])
	)
)
