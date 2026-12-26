# 2-second runs

**Status:** confirmed, with a twist. Two seconds gives the right answer on average. It is a single 2-second run that can't be trusted.

## What the runner does

The [documented command](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/content/docs/benchmarks.mdx#L45) sets `TFB_DURATION_MS=2000`, with a 1.2-second warmup and one trial.

## 2 s vs 30 s

`scripts/duration.ts` changes only the duration. It uses Hyper's own load worker, 2 load processes, 64 connections and the same warmup, with 8 passes of 2 s and 3 passes of 30 s in shuffled order. Every pass starts a fresh server. Median req/s (min-max).

**Plaintext, 16 pipelined**

| Server | 2 s | 30 s | Median change |
| --- | --- | --- | --- |
| Hyper minimal | 200.3k (190.6k-205.8k) | 197.6k (194.0k-197.8k) | -1.4% |
| Hyper default | 114.1k (**64.6k**-117.9k) | 116.1k (115.0k-116.6k) | +1.8% |
| Elysia v2 | 194.5k (**113.0k**-197.7k) | 191.2k (185.4k-200.1k) | -1.7% |

**JSON**

| Server | 2 s | 30 s | Median change |
| --- | --- | --- | --- |
| Hyper minimal | 164.9k (141.2k-171.9k) | 170.7k (164.4k-173.7k) | +3.5% |
| Hyper default | 134.5k (128.4k-137.7k) | 134.8k (132.1k-135.2k) | +0.2% |
| Elysia v2 | 161.8k (136.8k-175.9k) | 162.3k (159.3k-162.6k) | +0.3% |

**JSON POST**

| Server | 2 s | 30 s | Median change |
| --- | --- | --- | --- |
| Hyper minimal | 104.5k (87.9k-106.0k) | 103.9k (102.9k-104.4k) | -0.6% |
| Hyper default | 87.1k (81.6k-91.3k) | 88.5k (86.5k-89.1k) | +1.6% |
| Elysia v2 | 99.7k (95.3k-103.7k) | 100.2k (98.8k-100.6k) | +0.5% |

## What this shows

- **Short runs are not biased.** The medians differ by at most 3.5%, which suggests 1.2 s of warmup is enough here.
- **Single short runs are unreliable.** All 27 runs of 30 s landed within 5% of their median. Of the 72 runs of 2 s, 11 were further off than that, and the worst was 44% too low.
- **Short runs can flip the order.** In the 30 s JSON runs, Hyper minimal beat Elysia v2 every time. Comparing single 2 s runs, it won only 38 of 64 pairs.

There are more 2 s runs than 30 s runs, which widens their min-max range. The 5% comparison doesn't have that problem.

## Fix

Repeat the runs first, then make them longer. Repeating helps most: see [single trial](./03-single-trial.md). [`fixes/02-trials-order-and-versions.patch`](./fixes/02-trials-order-and-versions.patch) changes the defaults to 5 trials of 10 s. The documented command also has to drop `TFB_DURATION_MS=2000`, because it overrides the default.

## Limits

Measured on a shared VM, which can be noisier than an idle machine. Params + query was not part of this test.
