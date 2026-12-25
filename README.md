# Bun HTTP Framework Benchmark

Compare throughput benchmarks from various JavaScript HTTP framework

# Prerequisites

- [bombardier](https://github.com/codesenberg/bombardier)
- Nodejs
- Deno
- Bun

## Mixed API benchmark

Use the mixed benchmark to compare latency and capacity under a steady API
workload. Install [Grafana k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)
and put it on your PATH.

```sh
bun run benchmark:mixed bun/bun node/fastify deno/hono
```

The workload sends 45% parameterized reads, 25% JSON writes with nested bodies of
about 2 KB, 15% GETs and 5% POSTs across registered background routes, 5% health
checks, and 5% intentional 404s. It varies path parameters, query values, and
JSON payloads. Each request is checked for its expected response under load.
Large video transfers have their own endpoint test. The mixed run exercises
HTTP routing and serialization. It uses a local server with no database,
authentication, or external services.

The default run warms each server for two seconds and measures ten seconds at
1,000 scheduled RPS. That is about six minutes of load for 28 targets, plus
build and startup time. Compare p50, p95, and p99 at the same offered rate.
Latency includes the client connection wait and HTTP round trip. Timeouts and
missed arrivals count against the failure budget.

Use `--capacity` to sweep 1,000, 5,000, 10,000, and 20,000 RPS, with a five-second
warmup and 20 seconds at each rate per target. Capacity is the highest tested
rate with p99 at or below 50 ms and at most 1% failed or missed arrivals. Use
`--seconds=5` for a shorter sweep or `--rates` for a custom ladder. Shorter trials
are more sensitive to transient spikes. The load generator shares the test
machine with the server, so generator saturation can also limit the measured
capacity.

```sh
bun run benchmark:mixed --capacity --seconds=5 bun/bun node/fastify
bun run benchmark:mixed --rates=1000,5000,10000 bun/bun node/fastify
```

Omit target names to run all eligible targets. The printed run directory
contains the mixed report and raw k6 summaries.

## Endpoint benchmarks

Use these tests to isolate Ping, Query, Body, and Video performance.

```sh
bun benchmark
```

To run only specific targets, pass their runtime-qualified names:

```sh
bun benchmark bun/elysia node/effect
```

For a quick check, use a one-second warmup and one three-second trial per
endpoint. That is about eight minutes of load for 28 targets. Quick runs write
their own report and preserve the published results.

```sh
bun benchmark --quick bun/bun node/fastify
```

To select frameworks and optionally cap requests per second:

```sh
bun benchmark --interactive
```

To build and verify every supported framework without running a load test:

```sh
bun run verify
```

The benchmark and verifier use the same checks for status, response headers,
multiple query values, a missing query value, JSON round trips, the complete
video file, and every background route. Pass target names to
`bun run verify bun/bun node/fastify` to verify a subset.

Select frameworks with the arrow keys and Space, then press Enter and enter an
RPS limit. Use `0` or leave it blank for unlimited throughput. Results include
the emitted minified bundle size, startup time, and server RSS memory as
`before / after MB` in one column. Deno reports `n/a` for bundle size because it
runs directly.

The runner prints the path to the run directory, which contains the results
table, runtime versions, and per-target Bombardier logs. A successful, uncapped full run of every
target also updates `results/results.md` and generates `README.md` from
`README.template.md`. Use `./bench.sh` to invoke the same runner.

All Bun and Node targets are minified with `Bun.build` before their server
startup timer begins.

Effect HTTP v4 beta is included for both Bun and Node using one shared router
and the official adapter for each runtime.

Elysia AOT variants are included for both Bun and Node.

Deno targets run directly because `Bun.build` has no Deno target.

## Measurement and ranking

Each workload gets a 2-second warmup followed by three 10-second trials.
Ping, Query, and Body use 500 connections. Video uses 10. Each trial must
complete at least 99% of its requests with a 2xx response. Throughput is the
number of 2xx responses divided by elapsed seconds. The workload score is the
median of its three trials. The video trial also checks aggregate bytes received
against the number of successful responses.

The **Geomean** ranking gives each workload equal weight on a relative scale.
Doubling any workload's throughput has the same effect on the score. Startup,
bundle size, and RSS are reported separately. The bundle size measures the
emitted entry file. Runtime modules loaded separately are outside that figure.
Run uncapped to compare maximum throughput.

Every implementation registers the same deterministic background routes before
the measured routes. The isolated endpoint tests leave these routes idle. The mixed API benchmark sends requests to them.

Their shared path list lives in `src/extra-routes.mjs` and every handler returns
`ok`.

1. Ping
    - Request to [GET] `/`
    - Return `Hi`
    - Headers must contains text `Content-Type: text/plain`, additional context is acceptable eg. `Content-Type: text/plain; charset=utf-8`
2. Query
    - Send GET to `/id/:id`. Read the path parameter and the `name` query parameter.
    - Timed requests use `/id/42?source=bench&name=alice&tag=sample` and expect `42 alice`.
    - Parse the query by key regardless of parameter order. If `name` is absent, use an empty string. For example, `/id/1?id=1` returns `1 ` with a trailing space.
    - Return `Content-Type: text/plain` and `X-Powered-By: benchmark`.
3. Body
    - [POST] `/json`
    - Mirror body to response
    - Server **MUST parse body to JSON and serialize back to string**
    - For the benchmark, the request body will be sent as: `{ "hello": "world" }`
    - Expected response: `{ "hello": "world" }`
    - Headers must contains text `Content-Type: application/json`, additional context is acceptable eg. `Content-Type: application/json; charset=utf-8`.
4. Video
    - [GET] `/video`
    - Stream `public/kyuukurarin.mp4` without buffering the whole file in application memory.
    - Headers must contain `Content-Type: video/mp4`.
    - Uses 10 concurrent connections instead of 500 because the file is 14.1 MB.
    - Sends `Cache-Control: no-store` and a deliberately non-matching `If-None-Match` value, and validates that the server returns the complete file with `200` even when it emits an ETag.

## Requirement

- The framework must at-least has latest published in less than 9 month otherwise will be classified as unmaintained and removed unless is an industry standard (Express).

## Test machine specification

```
$ uname -a
Linux seia 7.0.11-1-cachyos #1 SMP PREEMPT_DYNAMIC Wed, 03 Jun 2026 22:05:15 +0000 x86_64 GNU/Linux
```

## Results

To view the results as bouncing balls, serve the repository from its root.

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Choose an endpoint or the overall score in the visual comparison. The horizontal memory bars show RSS after validation and after the final timed trial. By default, frameworks with the lowest final RSS appear first. [Open the visual comparison](http://127.0.0.1:8765/visual/).

These results are measured in req/s:

| Framework         | Runtime | Geomean    | Ping        | Query       | Body        | Video     | Bundle Size | Startup  | Memory Before/After |
| ----------------- | ------- | ---------: | ----------: | ----------: | ----------: | --------: | ----------: | -------: | ------------------: |
| bun               | bun     | 80,026.277 | 411,059.944 | 262,678.734 |  229,339.41 | 1,656.234 |      1.4 KB |   3.8 ms |      23.2 / 32.8 MB |
| elysia            | bun     |  78,681.93 | 416,120.328 | 249,191.806 | 227,499.341 | 1,624.678 |    158.3 KB |  14.2 ms |      39.1 / 40.1 MB |
| elysia-aot        | bun     | 78,469.659 | 413,381.246 | 256,091.274 | 225,683.532 | 1,586.944 |    123.0 KB |  16.7 ms |      38.1 / 39.2 MB |
| bun-web-standard  | bun     | 70,250.713 | 296,887.391 |   227,296.4 | 223,166.867 | 1,617.294 |      1.7 KB |   4.6 ms |      27.4 / 32.8 MB |
| h3                | bun     | 69,843.206 | 300,039.012 | 224,400.726 | 221,749.368 | 1,593.794 |     32.3 KB |   9.1 ms |      41.1 / 49.7 MB |
| hono              | bun     | 68,973.018 | 302,661.133 | 223,225.081 | 206,651.495 | 1,620.984 |     20.6 KB |   7.5 ms |      44.6 / 50.7 MB |
| effect            | bun     | 52,855.218 | 222,368.598 | 179,138.045 | 122,573.713 | 1,598.427 |    269.7 KB |  27.9 ms |      45.9 / 58.7 MB |
| hono              | deno    | 46,605.107 | 275,805.938 | 193,722.679 | 208,300.247 |   423.897 |         n/a |  35.6 ms |     68.0 / 115.7 MB |
| deno              | deno    | 45,327.177 | 237,034.766 | 182,424.269 | 230,620.064 |   423.295 |         n/a |  13.8 ms |      62.2 / 93.8 MB |
| deno-web-standard | deno    | 44,775.676 | 232,676.473 | 170,222.609 | 239,283.591 |   424.117 |         n/a |  15.6 ms |      64.0 / 90.2 MB |
| fastify           | bun     | 41,735.706 | 228,730.084 | 208,225.293 |   161,577.4 |    394.27 |    581.8 KB |  53.4 ms |     71.5 / 172.5 MB |
| ultimate-express  | node    | 40,531.745 | 420,787.482 | 111,446.275 |  139,640.99 |   412.135 |    585.9 KB |  57.3 ms |    108.8 / 259.8 MB |
| hyper-express     | node    | 39,009.825 | 219,748.913 | 189,319.462 | 150,069.761 |    370.92 |    248.1 KB |  30.0 ms |     95.1 / 218.9 MB |
| h3                | deno    | 37,717.094 | 200,207.342 | 145,443.236 | 164,000.354 |   423.774 |         n/a |  33.2 ms |     75.3 / 114.2 MB |
| fastify           | node    |  31,222.48 | 153,650.815 | 142,800.036 | 121,280.463 |   357.121 |    585.3 KB |  62.9 ms |    110.8 / 187.3 MB |
| elysia-aot        | node    | 30,543.119 | 147,309.692 | 134,976.707 | 115,640.502 |   378.489 |    142.8 KB |  50.8 ms |    101.5 / 172.0 MB |
| elysia            | node    | 30,357.158 | 146,964.846 | 132,246.808 | 113,726.625 |   384.223 |    187.5 KB |  41.4 ms |    101.7 / 183.5 MB |
| h3                | node    | 30,003.523 | 149,203.257 | 131,600.865 | 116,261.865 |   354.989 |     59.0 KB |  39.8 ms |    101.3 / 190.2 MB |
| express           | bun     | 26,636.177 | 125,841.096 | 110,212.893 |  90,234.476 |   402.217 |    836.3 KB |  33.9 ms |     59.9 / 151.1 MB |
| effect            | node    | 26,401.435 | 136,357.519 | 115,061.937 |  86,975.441 |   356.043 |    348.0 KB |  52.7 ms |    104.6 / 201.6 MB |
| hono              | node    | 24,981.956 | 141,795.824 | 117,558.642 | 100,526.348 |   232.438 |     46.0 KB |  40.7 ms |    111.6 / 188.6 MB |
| hapi              | node    | 19,815.344 |  92,929.308 |  81,689.005 |  59,798.974 |   339.622 |    740.7 KB | 113.6 ms |    117.8 / 179.6 MB |
| express           | node    | 15,966.849 |  65,885.239 |  59,746.003 |  47,982.731 |   344.108 |    618.3 KB |  50.4 ms |    105.3 / 213.9 MB |
| koa               | node    | 15,527.959 |  66,364.795 |  54,102.818 |   48,731.89 |   332.267 |    734.6 KB |  46.6 ms |    113.6 / 198.3 MB |
| adonis            | node    | 14,048.232 |  51,775.988 |  44,853.212 |  51,608.408 |   324.971 |      1.2 MB | 150.5 ms |    111.8 / 214.9 MB |
| nest              | node    |  12,873.09 |  49,326.428 |  45,251.742 |  37,041.984 |   332.141 |      1.3 MB | 100.0 ms |    143.1 / 218.4 MB |
| oak               | deno    |  9,613.059 |  37,470.767 |  34,932.657 |  26,949.071 |   242.091 |         n/a |  52.2 ms |    105.6 / 192.2 MB |
| acorn             | deno    |  7,237.057 |  17,753.489 |   18,680.84 |  19,852.752 |   416.627 |         n/a |  66.9 ms |     99.1 / 180.9 MB |

#### Note
The direct uWebSockets.js target is excluded because it benchmarks a C++ server through JavaScript bindings. HyperExpress and Ultimate Express bundle sizes omit the native uWebSockets binary.

See more detail in [results](https://github.com/SaltyAom/bun-http-framework-benchmark/tree/main/results)

## Notice

I highly recommended testing this benchmark on your machine yourself as performance in likely to vary between machine.

If you are unable to run Deno, please run each Deno app individually first until the Deno finish installing the package, then run the benchmark with `./bench.sh` or `bun benchmark`
