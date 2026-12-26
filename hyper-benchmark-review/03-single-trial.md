# One trial, fixed order, no spread

**Status:** confirmed from source and by measurement. The documented command runs one trial. The published data doesn't record how many were used.

## What the runner does

- [`TFB_TRIALS`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L273) defaults to 1, and the [documented command](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/content/docs/benchmarks.mdx#L45) doesn't set it. The runner can already take a median, it just isn't used.
- Frameworks run in a [fixed order](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L1593), Hyper first. Anything that changes during the session, such as heat, hits the same frameworks every time.
- Only one number per test is saved, so readers can't see the noise.

## Why it matters

Hyper's published lead over Elysia v2 RC:

| Plaintext | JSON | Params + query | JSON POST |
| --- | --- | --- | --- |
| +3.8% | +1.0% | +2.2% | -1.4% |

With the published settings on our machine, 15% of single 2 s runs were more than 5% away from the 30 s median. A lead of 1-4% from one run can't be told apart from noise.

The published data moves a lot between runs too. Between [22 December](https://github.com/pontusab/hyper/commit/bbe6c6f) and [25 December](https://github.com/pontusab/hyper/commit/c880454), with the same CPU model, Bun and Node.js versions:

| Framework | Test | 22 Dec | 25 Dec | Change |
| --- | --- | --- | --- | --- |
| Fastify | Plaintext | 234,200 | 309,320 | +32% |
| Nest | JSON | 75,416 | 47,781 | -37% |
| h3 | Plaintext | 386,745 | 346,420 | -10% |

Framework versions [aren't recorded](./09-reproducibility.md), so an update can't be ruled out as part of this.

## How many trials are enough?

Taken from the 72 runs of 2 s in `results/duration.json`, using every possible combination of runs:

| Trials | Median within 5% of the 30 s result | Worst case |
| --- | --- | --- |
| 1 | 85% | 44% off |
| 3 | 94% | 9% off |
| 5 | 98% | 5% off |

## Fix

[`fixes/02-trials-order-and-versions.patch`](./fixes/02-trials-order-and-versions.patch):

- runs 5 trials by default and reports the median
- shuffles the framework order in every trial and starts a fresh process each time
- saves every sample and the trial count, so the spread can be shown

When publishing, show the min-max range next to the median. If two ranges overlap, call it a tie.
