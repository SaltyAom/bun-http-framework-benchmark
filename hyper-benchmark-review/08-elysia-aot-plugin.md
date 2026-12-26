# Elysia v2 is built without its AOT plugin

**Status:** confirmed. It changes the bundle size, not the speed.

## What the runner does

Elysia v2 RC is listed as "Bun AOT" and built with [`bun compile --production --trim`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L661-L664). The [Elysia 2 deploy guide](https://next.elysiajs.com/patterns/deploy/#compile-to-binary) recommends Elysia's own AOT plugin, which only runs through `Bun.build`. The guide says that Bun's AOT option alone doesn't run it.

## Evidence

Elysia 2.0.0-rc.13:

| Measurement | As published | With the AOT plugin |
| --- | --- | --- |
| Hello-world bundle, minified | 155.9 KB | **98.2 KB** |
| Plaintext | 218.2k | 209.8k |
| JSON | 202.9k | 198.0k |
| Params + query | 178.2k | 169.5k |
| JSON POST | 132.4k | 129.5k |
| Memory after load | 28.2 MB | 27.6 MB |

Bundle sizes come from `scripts/setup.ts`, the rest from `scripts/corrected.ts` (median req/s). The throughput ranges overlap in every test, so the plugin made no measurable difference to speed here. The small gap is not in its favour.

## Why it matters

The published bundle column shows Elysia v2 at 155.9 KB. Built as its docs recommend, it is 37% smaller. Hyper's published 28.3 KB is still much smaller.

These routes have no schemas. The plugin also compiles validation, which this benchmark doesn't use.

## Fix

[`fixes/03-elysia-aot-plugin.patch`](./fixes/03-elysia-aot-plugin.patch) builds both the server and the hello-world bundle with the plugin:

```ts
import { aot } from 'elysia/plugin/aot/bun'

await Bun.build({
	entrypoints: ['src/index.ts'],
	compile: { outfile: 'server', aot: true, trim: true },
	minify: { whitespace: true, syntax: true },
	target: 'bun',
	plugins: [aot('src/index.ts', { target: 'bun' })]
})
```

The entry file has to export the Elysia instance, and should only call `.listen()` when `import.meta.main` is true.
