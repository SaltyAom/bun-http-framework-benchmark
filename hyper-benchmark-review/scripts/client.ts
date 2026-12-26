// Same servers, same 64 connections, different load clients.
import { bombard, hyperLoad, median, save, scenarios, shuffle, startServer, summary, table } from './lib'

const targets = ['hyper-minimal', 'hyper-default', 'elysia-published']
const rounds = Number(process.env.ROUNDS ?? 5)
const seconds = 2
const theirs = (workers: number) => async (port: number) =>
	(
		await hyperLoad({
			port,
			raw: scenarios.json.raw,
			workers,
			durationMs: seconds * 1000,
			warmupMs: 300
		})
	).rps
const clients = {
	'Hyper client, 2 processes (published setup)': theirs(2),
	'Hyper client, 1 process': theirs(1),
	bombardier: async (port: number) => (await bombard(port, 'json', seconds)).rps
}

const rows: { target: string; client: string; rps: number; serverCpu: number }[] = []
for (let round = 0; round < rounds; round++)
	for (const target of shuffle(targets)) {
		const server = await startServer(target)
		await bombard(server.port, 'json', 1)
		for (const client of shuffle(Object.keys(clients) as (keyof typeof clients)[])) {
			// Sample server CPU in the middle of the run, away from client startup
			const run = clients[client](server.port)
			await Bun.sleep(800)
			const [cpu, wall] = [server.cpuMs(), performance.now()]
			await Bun.sleep(1000)
			const serverCpu = (server.cpuMs() - cpu) / (performance.now() - wall)
			rows.push({ target, client, rps: await run, serverCpu })
		}
		await server.stop()
	}

save('client', { rounds, seconds, rows })
const pick = (target: string, client: string) =>
	rows.filter((r) => r.target === target && r.client === client).map((r) => r.rps)
console.log(
	table(
		['Load client (GET /json)', ...targets],
		Object.keys(clients).map((client) => [
			client,
			...targets.map((target) => summary(pick(target, client)))
		])
	)
)
console.log(
	'\nServer CPU, median cores used\n\n' +
		table(
			['Load client', ...targets],
			Object.keys(clients).map((client) => [
				client,
				...targets.map((target) =>
					median(
						rows
							.filter((r) => r.target === target && r.client === client)
							.map((r) => r.serverCpu)
					).toFixed(2)
				)
			])
		) +
		'\n'
)
for (const target of targets)
	console.log(
		target,
		`published setup vs bombardier: ${((median(pick(target, 'Hyper client, 2 processes (published setup)')) / median(pick(target, 'bombardier')) - 1) * 100).toFixed(0)}%`
	)
