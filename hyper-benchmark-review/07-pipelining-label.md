# Plaintext is pipelined, but the README and homepage don't say so

**Status:** confirmed from source. This is a labelling problem, not a measurement error.

## What is published

Plaintext sends [16 pipelined requests per batch](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L1607). JSON, params and POST send one at a time. Every framework gets the same treatment.

| Place | Mentions pipelining? |
| --- | --- |
| [Benchmarks docs page](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/content/docs/benchmarks.mdx#L17) | Yes |
| [README table](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/README.md#L62) | No |
| [Homepage chart](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/components/benchmark.tsx#L466-L469) | No |

## Why it matters

Side by side, "511,875 plaintext" and "310,063 JSON" look like the cost of serializing JSON. They are two different kinds of load.

## Fix

Label it wherever the number appears. [`fixes/05-labels-and-readme.patch`](./fixes/05-labels-and-readme.patch) does this for the README, the docs table and the homepage tab. Better still, also publish plaintext without pipelining, so all columns compare.
