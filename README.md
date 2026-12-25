# Bun HTTP Framework Benchmark

Compare throughput benchmarks from various JavaScript HTTP framework

# Prerequistes

- [bombardier](https://github.com/codesenberg/bombardier)
- Nodejs
- Deno
- Bun

# Run Test

```typescript
bun benchmark
```

To run only specific targets, pass their runtime-qualified names:

```sh
bun benchmark bun/elysia node/effect
```

To select frameworks and optionally cap requests per second:

```sh
bun benchmark --interactive
```

To build and verify every supported framework without running a load test:

```sh
bun run verify
```

The verifier starts frameworks one at a time and checks the three core routes,
the streamed video, and all background routes. Targets in the benchmark
blacklist are skipped.

Select frameworks with the arrow keys and Space, then press Enter and enter an
RPS limit. Use `0` or leave it blank for unlimited throughput. Results include
the emitted minified bundle size, startup time, and server RSS memory as
`before / after MB` in one column. Deno reports `n/a` for bundle size because it
runs directly.

Dump result will be available at `results/[benchmark-name].txt`

Each run updates `results/results.md` and generates `README.md` from
`README.template.md` with the results and `uname -a` output. Edit the template
to change the README. A selected-target run replaces the table with those
targets. If no target produces results, the run preserves `README.md`.

All Bun and Node targets are minified with `Bun.build` before their server
startup timer begins.

Effect HTTP v4 beta is included for both Bun and Node using one shared router
and the official adapter for each runtime.

Elysia AOT variants are included for both Bun and Node.

Deno targets run directly because `Bun.build` has no Deno target.

Test method: Average throughput

Every implementation registers the same deterministic background routes before
the measured routes. These routes are not requested during the load test; they
make route lookup and startup closer to a small real-world service while keeping
every run reproducible.

Their shared path list lives in `src/extra-routes.mjs` and every handler returns
`ok`.

1. Ping
    - Request to [GET] `/`
    - Return `Hi`
    - Headers must contains text `Content-Type: text/plain`, additional context is acceptable eg. `Content-Type: text/plain; charset=utf-8`
2. Query
    - Request to [GET] `/id/:id`
    - Extract path parameter, query string and setting headers.
    - For this benchmark, the request URL will be send as: `/id/1?name=bun`
    - Headers must contains `x-powered-by` to `benchmark`
    - Expected response: **"1 bun"** (`${id} ${query}`)
        - You **MUST NOT use hardcode string or index** to extract querystring.
        - In a real-world situation, there's no enforcement that the request will follow the specification, using hardcode index to extract `name=bun` querystring will be prone to error.
        - To test if it pass the requirement, the implementation should be able to extract querystring **dynamically** (please treat the value of 'name=bun' can be any value beside 'bun', for example 'alice', 'hina'), which means that the same code should be able to extract querystring, for example:
        - `/id/1?name=bun&id=1` -> should return `1 bun` not `1 bun&id=1`
        - `/id/1?id=1` -> should return `1 `
        - Query beside `name` maybe not need to be extracted and is optional
    - Headers must contains text `Content-Type: text/plain`, additional context is acceptable eg. `Content-Type: text/plain; charset=utf-8`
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
    - Sends `Cache-Control: no-store` and a deliberately non-matching `If-None-Match` value, and requires `200`, so every request transfers the full file even when the server emits an ETag.

## Requirement

- The framework must at-least has latest published in less than 9 month otherwise will be classified as unmaintained and removed unless is an industry standard (Express).

## Test machine specification

```
$ uname -a
Linux seia 7.0.11-1-cachyos #1 SMP PREEMPT_DYNAMIC Wed, 03 Jun 2026 22:05:15 +0000 x86_64 GNU/Linux
```

## Results

These results are measured in req/s:

| Framework         | Runtime | Average     | Ping       | Query      | Body       | Video    | Bundle Size | Startup  | Memory Before/After |
| ----------------- | ------- | ----------: | ---------: | ---------: | ---------: | -------: | ----------: | -------: | ------------------: |
| uws               | node    |  262,585.59 | 419,198.62 | 398,392.26 | 232,335.53 |   415.95 |      2.8 KB |  26.5 ms |     70.8 / 139.9 MB |
| elysia            | bun     | 232,545.863 | 423,308.36 | 273,993.62 | 231,257.68 | 1,623.79 |    158.3 KB |  14.9 ms |      34.6 / 39.5 MB |
| elysia-aot        | bun     |  231,975.04 | 419,854.08 | 276,899.99 | 229,483.98 | 1,662.11 |    123.0 KB |  24.2 ms |      37.5 / 38.1 MB |
| bun               | bun     | 198,302.585 | 271,135.28 | 292,490.79 | 227,957.88 | 1,626.39 |      2.3 KB |   3.2 ms |      24.5 / 33.0 MB |
| h3                | bun     |  193,914.28 | 303,621.77 | 243,425.54 | 227,002.05 | 1,607.76 |     32.3 KB |  10.2 ms |      30.1 / 41.0 MB |
| bun-web-standard  | bun     | 190,694.607 | 300,735.74 | 237,683.33 | 222,661.56 |  1,697.8 |      1.7 KB |   4.6 ms |      24.3 / 33.1 MB |
| hono              | bun     | 187,523.558 | 308,744.84 | 233,740.45 | 205,958.58 | 1,650.36 |     20.6 KB |   7.8 ms |      31.4 / 38.8 MB |
| hono              | deno    | 171,841.428 | 276,775.56 |  198,064.8 | 212,103.03 |   422.32 |         n/a |  36.2 ms |     66.6 / 100.7 MB |
| deno              | deno    | 168,690.053 | 236,659.19 | 205,343.88 | 232,338.42 |   418.72 |         n/a |  17.1 ms |      58.3 / 89.1 MB |
| ultimate-express  | node    |  165,167.38 | 411,831.96 | 114,730.02 | 133,651.62 |   455.92 |    585.9 KB |  73.3 ms |    106.5 / 237.7 MB |
| deno-web-standard | deno    |  162,647.65 | 229,712.44 | 180,296.16 | 240,161.33 |   420.67 |         n/a |  17.8 ms |      58.7 / 87.9 MB |
| fastify           | bun     |  154,083.63 | 228,745.11 |  221,082.2 | 166,106.13 |   401.08 |    581.8 KB |  55.8 ms |     68.7 / 225.2 MB |
| effect            | bun     | 135,402.543 | 227,070.07 | 191,682.11 | 121,263.84 | 1,594.15 |    269.7 KB |  28.1 ms |      43.6 / 58.0 MB |
| hyper-express     | node    | 134,444.065 | 213,306.24 | 181,117.75 | 142,993.43 |   358.84 |    248.1 KB |  67.3 ms |     77.4 / 186.9 MB |
| h3                | deno    | 130,262.835 | 200,587.08 |  154,120.4 | 165,921.48 |   422.38 |         n/a |  27.9 ms |     73.8 / 163.2 MB |
| fastify           | node    |  105,730.81 | 154,592.16 | 147,932.91 | 120,058.95 |   339.22 |    585.3 KB |  79.5 ms |    100.4 / 194.2 MB |
| h3                | node    | 100,535.335 | 153,846.81 | 132,792.04 | 115,144.97 |   357.52 |     59.0 KB |  38.2 ms |     85.0 / 225.1 MB |
| elysia-aot        | node    |   97,566.76 | 146,300.49 | 133,454.04 | 110,129.17 |   383.34 |    142.8 KB |  59.9 ms |     86.9 / 206.4 MB |
| elysia            | node    |   96,634.71 | 148,717.15 | 130,033.78 | 107,396.08 |   391.83 |    187.5 KB |  41.0 ms |     87.0 / 210.0 MB |
| hono              | node    |  91,091.073 |  147,892.6 | 117,759.52 |  98,490.55 |   221.62 |     46.0 KB |  37.1 ms |     98.7 / 203.5 MB |
| effect            | node    |  85,190.345 | 138,636.92 | 116,614.53 |  85,153.29 |   356.64 |    348.0 KB |  72.7 ms |     93.8 / 180.6 MB |
| express           | bun     |    81,921.6 | 124,620.47 | 115,625.68 |  87,040.48 |   399.77 |    836.3 KB |  41.5 ms |     54.2 / 171.3 MB |
| express           | node    |  43,160.413 |  66,006.56 |  58,373.45 |  47,908.71 |   352.93 |    618.3 KB |  50.1 ms |     87.9 / 214.7 MB |
| koa               | node    |  41,180.108 |  64,539.32 |  53,886.86 |  45,964.39 |   329.86 |    734.6 KB |  83.9 ms |     96.4 / 208.2 MB |
| adonis            | node    |   37,899.39 |  52,766.97 |  47,470.93 |  51,029.73 |   329.93 |      1.2 MB | 225.7 ms |    124.7 / 187.2 MB |
| oak               | deno    |  25,126.743 |  36,950.51 |  35,666.98 |   27,639.6 |   249.88 |         n/a |  82.8 ms |    103.0 / 194.3 MB |
| acorn             | deno    |  10,240.845 |  13,303.44 |  13,570.76 |  13,816.41 |   272.77 |         n/a | 226.2 ms |    104.8 / 262.8 MB |

#### Note
1. uws, hyperexpress and ultimate-express bundle size is not accurate because uwebsocket is a native binary that can't be compiled to single bundle, and bundle size is vary based on operating system and CPU architecture
2. uws is a C++ framework with JavaScript binding

See more detail in [results](https://github.com/SaltyAom/bun-http-framework-benchmark/tree/main/results)

## Notice

I highly recommended testing this benchmark on your machine yourself as performance in likely to vary between machine.

If you are unable to run Deno, please run each Deno app individually first until the Deno finish installing the package, then proceed to run benchmark using `bench.sh` or `npm run benchmark`
