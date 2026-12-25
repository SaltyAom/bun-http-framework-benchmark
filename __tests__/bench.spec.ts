import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'fs'
import { scoreTrial } from '../scripts/benchmark-mixed'
import {
	buildBenchmarkArgs,
	discoverFrameworks,
	measureThroughput,
	parseFrameworks,
	parseRps,
	renderReadme,
	renderResults
} from '../bench'
import {
	extraRoutes,
	matchesExtraPostRoute,
	matchesExtraRoute
} from '../src/extra-routes.mjs'

describe('benchmark options', () => {
	it('parses RPS', () => {
		expect(parseRps('25000')).toBe(25000)
		expect(parseRps('')).toBe(0)
		expect(() => parseRps('-1')).toThrow()
	})

	it('adds a rate limit only when configured', () => {
		expect(buildBenchmarkArgs(['http://localhost'], 1000)).toContain('-r')
		expect(buildBenchmarkArgs(['http://localhost'], 0)).not.toContain('-r')
		expect(buildBenchmarkArgs(['http://localhost'], 0, 10)).toContain('10')
	})

	it('selects framework arguments', () => {
		const available = ['bun/elysia', 'node/effect']

		expect(
			parseFrameworks(['bun/elysia', 'bun/elysia'], available)
		).toEqual(['bun/elysia'])
		expect(() => parseFrameworks(['elysia'], available)).toThrow(
			'Unknown framework'
		)
		expect(() =>
			parseFrameworks(['--interactive', 'bun/elysia'], available)
		).toThrow('cannot be combined')
	})

	it('excludes the direct uWebSockets.js target from benchmark selection', () => {
		const available = discoverFrameworks()
		expect(available).toContain('bun/bun')
		expect(() => parseFrameworks(['node/uws'], available)).toThrow('Unknown framework')
	})

	it('aligns the Markdown results table', () => {
		const markdown = renderResults([
			{
				name: 'elysia',
				runtime: 'bun',
				throughput: [1000, 900, 800, 700],
				bundleSize: 150 * 1024,
				startupMs: 12.3,
				memoryBefore: 10 * 1024 * 1024,
				memoryAfter: 12 * 1024 * 1024
			}
		])

		expect(markdown).toContain('| elysia    | bun     | 842.573 |')
		expect(markdown).toContain('| --------- | ------- | ------: |')
		expect(markdown).toContain('150.0 KB')
		expect(markdown).toContain('10.0 / 12.0 MB')
	})

	it('gives equal weight to relative throughput on every workload', () => {
		const common = {
			runtime: 'bun' as const,
			bundleSize: null,
			startupMs: 1,
			memoryBefore: null,
			memoryAfter: null
		}
		const results = renderResults([
			{ ...common, name: 'fast-ping', throughput: [100_000, 10_000, 10_000, 10] },
			{ ...common, name: 'balanced', throughput: [20_000, 10_000, 10_000, 100] }
		])
		expect(results.indexOf('| balanced')).toBeLessThan(results.indexOf('| fast-ping'))
		expect(() => renderResults([
			{ ...common, name: 'incomplete', throughput: [1000] }
		])).toThrow('Invalid throughput')
	})

	it('grades successful requests using elapsed time and rejects invalid trials', () => {
		const result = {
			req2xx: 99,
			req1xx: 0,
			req3xx: 0,
			req4xx: 1,
			req5xx: 0,
			others: 0,
			timeTakenSeconds: 2,
			bytesRead: 990
		}
		const output = (changes = {}) => JSON.stringify({ result: { ...result, ...changes } })
		expect(measureThroughput(output(), 10)).toBe(49.5)
		expect(() => measureThroughput(output({ others: 1 }))).toThrow('requires 99%')
		expect(() => measureThroughput(output({ bytesRead: 989 }), 10)).toThrow('fewer bytes')
		expect(() => measureThroughput(output({ req2xx: 0, req4xx: 0 }))).toThrow('0/0')
		expect(() => measureThroughput(output({ timeTakenSeconds: 0 }))).toThrow('invalid measurement')
	})

	it('defines unique background routes', () => {
		const routes = extraRoutes.flatMap((route) => [route, `${route}/submit`])

		expect(routes.length).toBeGreaterThanOrEqual(40)
		expect(new Set(routes).size).toBe(routes.length)
		expect(matchesExtraRoute('/users/verify/profile')).toBe(true)
		expect(matchesExtraPostRoute('/v2/en/users/verify/profile/submit')).toBe(true)
	})
})

describe('mixed API scoring', () => {
	const summary = {
		completed: 100,
		failed: 0,
		timedOut: 0,
		dropped: 0,
		p50: 2,
		p95: 10,
		p99: 50
	}

	it('accepts a trial at both budget limits and counts timeouts as failures once', () => {
		const trial = scoreTrial({ ...summary, failed: 1, timedOut: 1 }, 100, 1)
		expect(trial.passes).toBe(true)
		expect(trial.failureRate).toBe(0.01)
		expect(trial.timeoutRate).toBe(0.01)
		expect(trial.goodput).toBe(99)
	})

	it('charges unissued arrivals even when the generator did not flag them', () => {
		const trial = scoreTrial({ ...summary, completed: 98, dropped: 1 }, 100, 1)
		expect(trial.missed).toBe(2)
		expect(trial.failureRate).toBe(0.02)
		expect(trial.passes).toBe(false)
	})

	it('rejects excessive p99 and never passes an empty trial', () => {
		expect(scoreTrial({ ...summary, p99: 51 }, 100, 1).passes).toBe(false)
		const empty = scoreTrial({ ...summary, completed: 0, p50: null, p95: null, p99: null }, 100, 1)
		expect(empty.passes).toBe(false)
		expect(empty.failureRate).toBe(1)
	})
})

describe('README generation', () => {
	it('renders the real template without losing benchmark or visual instructions', () => {
		const template = readFileSync(
			new URL('../README.template.md', import.meta.url),
			'utf8'
		)
		const results = renderResults([
			{
				name: 'elysia',
				runtime: 'bun',
				throughput: [1000, 900, 800, 700],
				bundleSize: 1024,
				startupMs: 12.3,
				memoryBefore: null,
				memoryAfter: null
			}
		])
		const uname = 'Linux benchmark-host 6.0 x86_64 GNU/Linux'
		const readme = renderReadme(template, { results, uname })

		expect(readme).toContain(`These results are measured in req/s:\n\n${results}`)
		expect(readme).toContain(`$ uname -a\n${uname}\n`)
		expect(readme).toContain('bun benchmark bun/elysia node/effect')
		expect(readme).toContain('To view the results as bouncing balls')
		expect(readme).toContain('The vertical memory chart below the balls')
		expect(readme).toContain('The mixed API benchmark sends requests to them.')
		expect(readme).toContain('See more detail in [results]')
		expect(readme).not.toContain('{{results}}')
		expect(readme).not.toContain('{{uname}}')
		expect(readme).not.toContain('Intel Core i7-13700K')
		expect(readme).not.toContain('- Bun 1.4.2')
		expect(readme).not.toContain('- Node 26.1.0')
		expect(readme).not.toContain('- Deno 2.9.4')
	})

	it('rejects missing or duplicate placeholders', () => {
		const template = '{{results}}\n{{uname}}'
		for (const token of ['{{results}}', '{{uname}}']) {
			for (const invalid of [template.replace(token, ''), template + token])
				expect(() =>
					renderReadme(invalid, { results: 'table', uname: 'system' })
				).toThrow(`exactly one ${token}`)
		}
	})

	it('preserves dollar sequences and does not replace placeholders inside values', () => {
		const results = "$& $` $' $$ {{uname}}"
		const uname = '{{results}} $&'

		expect(
			renderReadme('before {{results}} between {{uname}} after', {
				results,
				uname
			})
		).toBe(`before ${results} between ${uname} after`)
	})
})
