# `bench:full` runs Elysia on a slower path

**Status:** confirmed. We found no published results from this suite, so no public claim depends on it.

## What the suite does

In `tools/bench-suite.ts`, Hyper is served with [`Bun.serve({ routes, fetch })`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-suite.ts#L230-L235). Elysia is served with only [`fetch: e.fetch`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-suite.ts#L281-L285), not with `.listen()`, its normal entry point. The published runner, `bench-techempower.ts`, does use `.listen()`.

## Evidence

`scripts/wiring.ts`: Elysia 1.4.34, bombardier, 5 rounds of 1 s, shuffled. Median req/s (min-max).

| Test | `.listen()` | `Bun.serve({ fetch })` | Change |
| --- | --- | --- | --- |
| Plaintext | 214.5k (192.6k-220.1k) | 188.5k (177.8k-197.0k) | -12% |
| JSON | 194.3k (178.8k-209.7k) | 183.8k (174.2k-189.3k) | -5% |
| Params | 170.9k (146.0k-174.9k) | 147.4k (119.1k-161.1k) | -14% |
| POST | 119.2k (113.5k-125.6k) | 109.9k (102.7k-114.7k) | -8% |

The ranges overlap in every test, but the direction is the same in all four.

## Fix

Use `.listen()`: [`fixes/04-bench-full-elysia-listen.patch`](./fixes/04-bench-full-elysia-listen.patch). The patched suite runs and passes its own response checks.
