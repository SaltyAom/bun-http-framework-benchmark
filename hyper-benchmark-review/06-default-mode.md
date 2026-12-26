# Hyper's default mode is measured but not published

**Status:** confirmed from source and by measurement. The use of minimal mode is disclosed.

## What is published

The runner measures Hyper [twice](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L929-L943): `hyper-aot`, named "Hyper (minimal)", and `hyper-default`, named "Hyper". The [published data](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/lib/benchmark-data.json#L14-L15) differs from what the runner produces:

- the minimal result is named "Hyper"
- the `hyper-default` row is missing

On the homepage, that row appears under the heading ["Performance by default."](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/components/benchmark.tsx#L37) A [line below the chart](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/components/benchmark.tsx#L468) says that Hyper runs in minimal mode. The [docs page](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/content/docs/benchmarks.mdx) and README say so too, and mention that `hyper-default` can be run locally. No published page shows its numbers.

[Minimal mode](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/packages/core/src/security/defaults.ts#L70-L83) turns off security headers, HSTS, the method-override check and the request timeout. Body limits, JSON depth limits and prototype-pollution checks stay on.

## Evidence

From `scripts/corrected.ts` (bombardier, 5 trials of 5 s, no pipelining), median req/s:

| Test | Minimal | Default | Difference |
| --- | --- | --- | --- |
| Plaintext | 208.0k | 162.7k | -22% |
| JSON | 198.0k | 163.1k | -18% |
| Params + query | 170.3k | 155.6k | -9% |
| JSON POST | 137.7k | 130.3k | -5% |

With the published setup, where plaintext is pipelined, default mode was 41% slower on plaintext (116.1k vs 197.6k, [30 s runs](./02-short-runs.md)).

## Why it matters

Comparing in minimal mode is reasonable, because most other frameworks don't add these headers either. But someone who installs Hyper and changes nothing gets the default mode, and "Performance by default" describes a result they won't see.

## Fix

1. Publish both rows, with the names the runner already uses: "Hyper (minimal)" and "Hyper".
2. Until default mode is measured on the same machine, label the current row "Hyper (minimal)": [`fixes/05-labels-and-readme.patch`](./fixes/05-labels-and-readme.patch).
3. Change the heading, or use the default row for it.
