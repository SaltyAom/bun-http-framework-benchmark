# No latency is measured

**Status:** confirmed from source.

## What the runner does

The published runner records [throughput, memory and bundle size](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L1551-L1562). It takes no latency measurements.

The separate `bench:full` suite does record p50, p95 and p99, but its results aren't published. It also keeps only the [first 40,000 samples](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-suite.ts#L487) of each run. At 200,000 req/s that covers the first 0.2 seconds.

## Why it matters

Throughput hides slow requests. Two servers with the same req/s can have very different p99 values, and users notice the slow ones.

## Evidence

Latency at the same offered load is the fairest comparison, because it doesn't depend on how fast each server can go. `scripts/latency.ts`: `GET /json` at 50,000 req/s, bombardier, 64 connections, 5 rounds of 3 s, shuffled. Median in ms (min-max).

| Server | p50 | p99 |
| --- | --- | --- |
| Hyper minimal | 0.345 (0.331-0.362) | 1.082 (1.047-1.197) |
| Hyper default | 0.415 (0.402-0.449) | 1.228 (1.208-1.434) |
| Elysia v2, AOT plugin | 0.322 (0.317-0.353) | 1.111 (1.070-1.179) |

Hyper minimal and Elysia v2 are tied. Hyper's default mode is slightly slower, with no overlap.

## Fix

Use a client that reports percentiles, and publish p50 and p99 next to req/s:

```bash
# At full speed
bombardier --fasthttp -c 64 -d 10s -l http://127.0.0.1:3000/json

# At a fixed rate, the same for every framework
bombardier --fasthttp -c 64 -d 10s -r 50000 -l http://127.0.0.1:3000/json
```

Choose a rate that every framework in the table can sustain, and check the achieved rate.
