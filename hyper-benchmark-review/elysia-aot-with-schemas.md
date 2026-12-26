# Elysia's AOT plugin on routes with schemas

**Status:** measured. This is background for [issue 8](./08-elysia-aot-plugin.md), not an issue with Hyper's published results: Hyper's benchmark has no schemas.

## Summary

If an Elysia v2 app has schemas and is built with `bun compile`, use the AOT plugin. Without it, the app was 17-36% slower than on Bun's normal JIT. With it, the app was about as fast as on the JIT, started faster and used less memory.

There are two separate AOT compilers here:

- **Bun AOT** turns JavaScript into machine code. `bun compile` uses it by default, and so does Hyper's runner. Bun marks it as experimental.
- **Elysia's AOT plugin** generates route handlers and validators at build time.

## Throughput

`scripts/schema.ts`: the four benchmark routes with TypeBox schemas for input and response. Bombardier, 64 connections, 8 shuffled rounds of 1 s. Median req/s (min-max).

| Build | Plaintext | JSON | Params + query | JSON POST |
| --- | --- | --- | --- | --- |
| Bun JIT | 222.1k (212.7k-233.4k) | 213.1k (205.3k-226.3k) | 179.8k (158.9k-186.1k) | 138.9k (124.9k-144.3k) |
| Bun JIT + plugin | 224.9k (208.1k-230.2k) | 218.0k (211.4k-223.8k) | 180.6k (173.2k-184.9k) | 141.3k (137.2k-143.9k) |
| Bun AOT | 185.4k (177.3k-189.5k) | 171.0k (164.9k-179.2k) | 115.1k (107.2k-118.7k) | 90.7k (82.7k-94.5k) |
| Bun AOT + plugin | 219.3k (208.5k-224.7k) | 209.0k (196.1k-216.8k) | 174.2k (167.0k-176.9k) | 141.8k (138.9k-143.7k) |

Average difference per round (95% confidence interval):

| Comparison | Plaintext | JSON | Params + query | JSON POST |
| --- | --- | --- | --- | --- |
| Plugin, with Bun JIT | 0.5% (-2.2% to 3.3%) | 1.6% (-2.3% to 5.6%) | 1.7% (-2.5% to 5.9%) | 2.4% (-1.8% to 6.7%) |
| Plugin, with Bun AOT | **18.5%** (16.7% to 20.3%) | **21.6%** (16.8% to 26.5%) | **51.2%** (46.1% to 56.6%) | **58.5%** (54.1% to 63.0%) |
| Identical copy (noise) | -1.3% (-4.3% to 1.8%) | 1.0% (-1.5% to 3.6%) | -1.5% (-5.2% to 2.5%) | -0.2% (-5.3% to 5.1%) |

So the plugin doesn't make requests faster by itself. It prevents a slowdown caused by Bun AOT.

## Why

Without the plugin, Elysia and TypeBox generate code at runtime with `new Function`: 24 times for these four routes. With the plugin, the count is 0.

A Bun AOT executable has no JIT, and [Bun's docs](https://github.com/oven-sh/bun/blob/f4d77acea0cafb126149762d7b155707ac7d99ec/docs/compiler/aot.mdx#L42-L46) say that code from `new Function` is interpreted. They recommend the JIT when a library generates its hot code that way, "as some validators and serializers do".

This fits the results: the slowdown only appears with Bun AOT, only with schemas, and disappears with the plugin. We did not profile individual requests.

## Startup and memory

`scripts/schema-startup.ts`: POST routes that each have their own 5-field schema. 20 shuffled rounds, median. "All routes" is the time from process start until every route has answered one request.

| Build | First response, 25 routes | All routes, 25 | All routes, 1,000 | Private memory, 1,000 |
| --- | --- | --- | --- | --- |
| Bun JIT | 37.2 ms | 59.0 ms | 484.9 ms | 59.8 MB |
| Bun JIT + plugin | 20.1 ms | 29.0 ms | 263.6 ms | 36.9 MB |
| Bun AOT | 8.0 ms | 15.7 ms | 245.1 ms | 15.5 MB |
| Bun AOT + plugin | **6.7 ms** | **9.6 ms** | **119.5 ms** | **10.4 MB** |

Here the plugin helps with both of Bun's compilers. We use private memory because total RSS includes pages of the executable file, and differed by over 1 MB between two identical copies.

## Size

| App | Bundle, no plugin | Bundle, plugin | Bun AOT binary, no plugin | Bun AOT binary, plugin |
| --- | --- | --- | --- | --- |
| Four benchmark routes | 350.0 KB | 155.0 KB | 61.5 MiB | 55.0 MiB |
| 25 routes | 353.8 KB | 151.6 KB | 61.6 MiB | 54.9 MiB |
| 1,000 routes | 531.3 KB | **881.5 KB** | 62.6 MiB | 58.5 MiB |

The plugin removes TypeBox but adds code for every route, so the bundle can grow in large apps. Elysia's docs mention this too.

## Is validation still complete?

We sent valid and invalid requests to builds with and without the plugin, using Bun AOT. Both accepted and rejected the same requests, returned 500 for invalid responses and removed undeclared fields.

One difference: outside production mode, validation errors from the plugin build leave out `detail`, `found`, `expected` and `errors`. In production mode both builds return the same short error. With `allowUnsafeValidationDetails`, both include details, with slightly different wording.

## Limits

- Elysia 2.0.0-rc.13 and Bun 1.5.0 on a Linux x64 VM. Bun AOT is experimental, so this can change.
- Only TypeBox schemas were tested, not Zod or Valibot.
- The validation check covers a handful of requests. It is not a full test suite.

## Reproduce

```bash
bun scripts/setup.ts           # skip if already done
bun scripts/setup-schema.ts    # build all variants
bun scripts/schema-startup.ts  # startup and memory, 30 seconds
bun scripts/schema.ts          # throughput, 4 minutes
```
