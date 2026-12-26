# The load client limits the result

**Status:** confirmed on Linux x64. Not tested on macOS or Apple M4, where the published run was made.

## What the runner does

The runner uses its own client, written with `Bun.connect`, split over
[`TFB_LOAD_WORKERS`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L269) processes.
The [documented command](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/content/docs/benchmarks.mdx#L45) uses 2.

[Bun's benchmarking guide](https://github.com/oven-sh/bun/blob/f4d77acea0cafb126149762d7b155707ac7d99ec/docs/project/benchmarking.mdx#L18-L21) says "you must use an HTTP benchmarking tool that is at least as fast as `Bun.serve()`, or your results will be skewed". It recommends bombardier, oha or http_load_test.

## Evidence

`scripts/client.ts`: `GET /json`, same server binaries, 64 connections, 5 rounds of 2 s, shuffled. Median req/s (min-max).

| Load client | Hyper minimal | Hyper default | Elysia 2.0.0-rc.13 |
| --- | --- | --- | --- |
| Hyper client, 2 processes (published setup) | 155.3k (134.9k-163.5k) | 129.9k (108.5k-142.6k) | 156.8k (145.0k-168.1k) |
| Hyper client, 1 process | 222.9k (221.5k-232.2k) | 147.9k (139.6k-158.3k) | 227.2k (222.6k-229.9k) |
| bombardier 1.2.6 | 230.7k (208.4k-233.6k) | 185.6k (167.0k-190.3k) | 224.9k (215.1k-235.2k) |

The published setup reads 30-33% lower than bombardier against the same servers, and the ranges don't overlap for any of them. The custom client with one process is close to bombardier for two servers, but 20% lower for Hyper's default mode.

## Why it matters

- The absolute numbers describe the client as much as the server.
- It affects Hyper too, so this is not a bias toward Hyper.
- It changes the gaps. Hyper's default mode trails minimal mode by 16% with the published setup, 20% with bombardier and 34% with one custom client process.

A busy server doesn't rule this out: it used about one full core with every client (0.93-1.01), yet throughput still depended on the client. We did not find the cause.

## Fix

1. Use bombardier or oha for the tests without pipelining. It also solves [error counting](./01-optimistic-counting.md) and [latency](./05-no-latency.md). `bombard()` in [`scripts/lib.ts`](./scripts/lib.ts) is a working version:

   ```bash
   bombardier --fasthttp -c 64 -d 10s -l -p r -o json http://127.0.0.1:3000/json
   ```

2. Keep the custom client only for pipelined plaintext.
3. Check the client before publishing: measure one server with two different clients. If they disagree by more than the run-to-run spread, the client is part of the result.
