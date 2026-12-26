# Failed responses count as successful requests

**Status:** confirmed. This doesn't show that the published numbers are inflated, only that the runner would not notice if they were.

## What the runner does

1. Before the load starts, [`verifyEndpoints()`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L1455-L1507) checks each endpoint once.
2. Each load process sends [one probe request](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L116-L143) and remembers the size of that response.
3. During the load it [only adds up received bytes](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L200-L208). Once enough bytes arrive, the whole batch counts as completed. The status code is never read again.
4. If the probe itself fails, a fallback path [counts every complete response](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L209-L228), whatever its status.
5. When a connection [closes or errors](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L230-L231), it is dropped without being recorded.

The output has no field for errors, and the process still exits with code 0.

## Evidence

`scripts/counting.ts` runs the unmodified load worker for 2 seconds against servers that fail on purpose. Each one passes the first check with a normal 200.

| Server behaviour | 200s sent | Failures sent | Reported as completed | Reported req/s | Exit code |
| --- | --- | --- | --- | --- | --- |
| Healthy | 588,224 | 0 | 588,222 | 293,967 | 0 |
| Every response is a 500 | 2 | 420,134 | **420,134** | **209,972** | 0 |
| Every response is a 500, probe included | 1 | 453,465 | **453,464** | **226,630** | 0 |
| Every response is a 500 with an empty body | 2 | 64 | 0 | 0 | 0 |
| 90% of connections dropped after 50 ms | 566,206 | 58 | 566,204 | 283,065 | 0 |

- **Overcounting:** a server that only returns errors gets a normal-looking score.
- **Undercounting:** if the error response is smaller than the probed one, every connection waits forever and the score is 0. No error is shown.
- **Lost connections:** with 58 of 64 connections gone, the score still looks healthy.

## Why it matters

Errors are often faster than real work, so a framework that fails under load can score higher than one that doesn't. In our own runs, bombardier checked 68.9 million responses from Hyper and Elysia and all were 2xx. That says nothing about the published run or the other frameworks.

## Fix

[`fixes/01-count-only-valid-responses.patch`](./fixes/01-count-only-valid-responses.patch) keeps the client but checks the status code of every response. The run now fails if:

- the probe or any later response isn't a 200
- a response changes size
- a connection closes early or never answers

The same test with the patch:

| Server behaviour | Exit code | Message |
| --- | --- | --- |
| Healthy | 0 | 628,404 completed |
| Every response is a 500 | 1 | `invalid run: response was not HTTP 200 or changed size` |
| Every response is a 500, probe included | 1 | `invalid run: probe response was not HTTP 200` |
| Every response is a 500 with an empty body | 1 | `invalid run: response was not HTTP 200 or changed size` |
| 90% of connections dropped after 50 ms | 1 | `invalid run: server closed a connection during the run` |

In a short comparison on real servers, the patched client was not slower than the original.

For tests without pipelining, bombardier or oha is simpler: both report status codes. This repository uses bombardier and rejects runs with less than 99% 2xx responses.
