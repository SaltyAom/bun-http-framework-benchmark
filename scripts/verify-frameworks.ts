import {
	buildFramework,
	discoverFrameworks,
	ensurePortFree,
	parseFrameworks,
	startServer,
	validateServer,
	waitForStartup
} from '../bench'

await ensurePortFree()

const available = discoverFrameworks()
const requested = parseFrameworks(Bun.argv.slice(2), available)
const frameworks = requested.length ? requested : available
const failures: string[] = []
let stopCurrent: (() => Promise<void>) | undefined

process.on('SIGINT', async () => {
	await stopCurrent?.()
	process.exit(130)
})

for (const target of frameworks) {
	process.stdout.write(`${target} ... `)
	try {
		await buildFramework(target)
		const server = startServer(target, true)
		stopCurrent = server.stop
		const { response } = await waitForStartup(server.startedAt)
		await validateServer(response)
		console.log('ok')
	} catch (error) {
		const message = (error as Error)?.message || String(error)
		failures.push(`${target}: ${message}`)
		console.log(`failed (${message})`)
	} finally {
		await stopCurrent?.()
		stopCurrent = undefined
	}
}

if (failures.length) {
	console.error(`\n${failures.length}/${frameworks.length} frameworks failed:`)
	failures.forEach((failure) => console.error(`- ${failure}`))
	process.exitCode = 1
} else {
	console.log(`\nAll ${frameworks.length} frameworks passed`)
}
