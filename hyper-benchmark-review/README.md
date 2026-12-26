# Review of Hyper's published benchmark

A review of the HTTP benchmark published by [Hyper](https://github.com/pontusab/hyper), with evidence, reproduction scripts and a fix for each issue.

> **Disclosure:** this repository is maintained by SaltyAom, who also maintains Elysia, one of the compared frameworks. Every number below can be reproduced with the scripts in this folder.

Reviewed: Hyper commit [`ee96759`](https://github.com/pontusab/hyper/tree/ee967594bdb1fb13c5b4a8e075063560d5436725), runner [`tools/bench-techempower.ts`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts), data published on 25 December 2026.

## Summary

Hyper is fast. In minimal mode it performs about the same as Elysia v2. The published benchmark can't support a finer ranking than that: it counts failed responses as successes, measures each result once for 2 seconds, and leaves out Hyper's default mode.

| # | Issue | Effect | Fix |
| --- | --- | --- | --- |
| [1](./01-optimistic-counting.md) | Failed responses count as successful requests | A server returning only 500s scores 210k req/s | [Patch 1](./fixes/01-count-only-valid-responses.patch) |
| [2](./02-short-runs.md) | 2-second runs | Right on average, but single runs were up to 44% off | [Patch 2](./fixes/02-trials-order-and-versions.patch) |
| [3](./03-single-trial.md) | One trial, fixed order, no spread | Published leads of 1-4% are smaller than the noise | [Patch 2](./fixes/02-trials-order-and-versions.patch) |
| [4](./04-load-client.md) | The load client limits the result | Reads 30-33% lower than bombardier here | Use bombardier or oha |
| [5](./05-no-latency.md) | No latency | Slow tails are invisible | Use bombardier or oha |
| [6](./06-default-mode.md) | Hyper's default mode is measured but not published | Default mode is 5-22% slower than the published mode | Publish both rows |
| [7](./07-pipelining-label.md) | Pipelining isn't mentioned in the README or on the homepage | Plaintext and JSON look comparable | [Patch 5](./fixes/05-labels-and-readme.patch) |
| [8](./08-elysia-aot-plugin.md) | Elysia v2 is built without its recommended AOT plugin | Bundle reads 156 KB instead of 98 KB, no speed effect | [Patch 3](./fixes/03-elysia-aot-plugin.patch) |
| [9](./09-reproducibility.md) | Stale README, no recorded versions | README claims a 27% lead, its own source says 4% | [Patch 2](./fixes/02-trials-order-and-versions.patch), [patch 5](./fixes/05-labels-and-readme.patch) |
| [10](./10-bench-full-wiring.md) | `bench:full` runs Elysia on a slower path | 5-14% slower, not used in published results | [Patch 4](./fixes/04-bench-full-elysia-listen.patch) |

## Results with the fixes applied

`scripts/corrected.ts`: bombardier, 64 connections, no pipelining, 5 trials of 5 s in shuffled order, a fresh process per trial. Median req/s (min-max). All 68.9 million responses were 2xx.

| Server | Plaintext | JSON | Params + query | JSON POST |
| --- | --- | --- | --- | --- |
| Hyper, minimal mode | 208.0k (189.2k-213.7k) | 198.0k (193.3k-213.5k) | 170.3k (151.7k-184.4k) | 137.7k (122.8k-142.0k) |
| Hyper, default mode | 162.7k (158.3k-174.8k) | 163.1k (144.3k-177.4k) | 155.6k (133.0k-164.4k) | 130.3k (113.9k-139.2k) |
| Elysia v2, AOT plugin | 209.8k (205.7k-224.5k) | 198.0k (183.3k-205.8k) | 169.5k (162.1k-179.6k) | 129.5k (118.1k-138.3k) |
| Elysia v2, as Hyper builds it | 218.2k (185.0k-226.0k) | 202.9k (178.4k-211.8k) | 178.2k (171.6k-184.7k) | 132.4k (128.7k-143.9k) |

- **Hyper minimal vs Elysia v2:** a tie. The ranges overlap in every test.
- **Hyper default vs Elysia v2 (AOT plugin):** 22% slower on plaintext and 18% on JSON, with no overlap. Params (-8%) and POST (+1%) overlap.

The two Elysia builds run at the same speed. The 2-5% between them is noise ([details](./08-elysia-aot-plugin.md)). That only holds for routes without schemas, like the ones here. [With schemas](./elysia-aot-with-schemas.md), the plugin build was 19-59% faster.

The load client matters here. With Hyper's own client and 30-second runs, minimal mode was ahead of Elysia v2 by 5% on JSON and 4% on POST ([details](./02-short-runs.md)). Neither result shows a clear winner.

## What the benchmark gets right

- We found no benchmark-specific shortcuts in Hyper's request path, such as prebuilt responses for the tested routes.
- All frameworks get the same client, connection count and pipelining.
- In the published runner, Elysia uses `.listen()`, its normal entry point.
- The docs say that minimal mode is used, that the client shares the machine with the server, and that runtimes differ.
- Hyper used the least memory of the builds measured here: 26 MB against 28 MB for Elysia v2.

## Limits of this review

- The issue pages and the results above come from a cloud VM with 4 vCPUs (Intel Xeon at 2.3 GHz, Linux x64), running Bun 1.5.0. The published run used an Apple M4. Absolute numbers don't transfer, and percentages may not either.
- The load client shares the machine with the server, as in Hyper's setup.
- Only Hyper and Elysia were measured again. The Node.js, Go and PHP targets were not.
- Claims about the homepage come from its source code, not from the live site. Bun's and Elysia's docs were read from their source repositories too.
- Nothing here shows that the published numbers contain failed responses. The problem is that the runner could not tell.

## Reproduce

On macOS or Linux, this runs everything in about 45 minutes and adds the results to this page. It needs git and Bun. See [Run locally](./RUN-LOCALLY.md) for a quick check first.

```bash
bunx bun@1.5.0 scripts/run.ts
```

Or run one script at a time, with Bun 1.5.0:

```bash
bun scripts/setup.ts      # clone Hyper at the reviewed commit, build all servers
bun scripts/counting.ts   # issue 1, 10 seconds
bun scripts/duration.ts   # issues 2 and 3, 20 minutes
bun scripts/client.ts     # issue 4, 2 minutes
bun scripts/latency.ts    # issue 5, 1 minute
bun scripts/aot.ts        # issue 8, 4 minutes
bun scripts/wiring.ts     # issue 10, 1 minute
bun scripts/corrected.ts  # results above, 9 minutes
```

The [schema test](./elysia-aot-with-schemas.md#reproduce) has its own setup script.

Raw data for every table is in [`results/`](./results).

Setup also makes a copy of Hyper with all patches applied. To test it:

```bash
HYPER_RUNNER=$PWD/.work/hyper-fixed/tools/bench-techempower.ts bun scripts/counting.ts
```
