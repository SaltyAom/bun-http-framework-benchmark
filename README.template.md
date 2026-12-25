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
{{uname}}
```

## Results

To view the results as bouncing balls, serve the repository from its root.

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Choose an endpoint or the overall score in the visual comparison. The vertical memory chart below the balls shows RSS after validation and after the final timed trial. [Open the visual comparison](http://127.0.0.1:8765/visual/).

These results are measured in req/s:

{{results}}

#### Note
The direct uWebSockets.js target is excluded because it benchmarks a C++ server through JavaScript bindings. HyperExpress and Ultimate Express bundle sizes omit the native uWebSockets binary.

See more detail in [results](https://github.com/SaltyAom/bun-http-framework-benchmark/tree/main/results)

## Notice

I highly recommended testing this benchmark on your machine yourself as performance in likely to vary between machine.

If you are unable to run Deno, please run each Deno app individually first until the Deno finish installing the package, then run the benchmark with `./bench.sh` or `bun benchmark`
