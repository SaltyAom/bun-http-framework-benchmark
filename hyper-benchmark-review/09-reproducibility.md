# The published numbers can't be traced to a run

**Status:** confirmed from source and git history.

## README and data file disagree

The README names [`benchmark-data.json`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/apps/website/lib/benchmark-data.json) as [its source](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/README.md#L62), but still shows the 22 December run. The data file was refreshed on 25 December.

Hyper's lead over Elysia v2 RC:

| Test | README | Data file |
| --- | --- | --- |
| Plaintext | +27.0% (511,875 vs 402,964) | +3.8% (516,347 vs 497,578) |
| JSON | +17.0% (310,063 vs 265,057) | +1.0% (317,703 vs 314,564) |
| JSON POST | +32.1% (215,484 vs 163,083) | -1.4% (219,780 vs 222,930) |

## Framework versions are not recorded

Competitors are installed as [`latest`, `beta`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L323-L337) and [`rc`](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L360). The [report](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L1705-L1717) stores Bun and Node versions, but no framework versions, no Hyper commit and no trial count. The install is also skipped when the temp folder already has the packages, so `latest` can mean an older version.

## One refresh updated only Hyper

[Commit 96c2ecb](https://github.com/pontusab/hyper/commit/96c2ecb478818c6d7ee7e2cb1d1b04abd69c1a97) changed the run date from 22 to 23 December and these values:

| Hyper | Before | After |
| --- | --- | --- |
| JSON | 310,063 | 319,763 |
| Params + query | 283,500 | 294,942 |
| JSON POST | 215,484 | 219,600 |
| Plaintext | 511,875 | 511,875 |

The other 11 frameworks kept their exact 22 December values under the new date. [Commit c880454](https://github.com/pontusab/hyper/commit/c880454c2e1053cf3cf21baa2e0f04c5b7cc53cf) replaced this with a full run on 25 December, so it no longer affects the data file. The commits don't explain the partial refresh.

## The header describes a different setup

The runner's header calls it [TechEmpower-compliant, with 256 connections](https://github.com/pontusab/hyper/blob/ee967594bdb1fb13c5b4a8e075063560d5436725/tools/bench-techempower.ts#L3-L11). The published run used 64 connections, one server process and 2-second runs.

## Fix

1. Sync the README with the data file: [`fixes/05-labels-and-readme.patch`](./fixes/05-labels-and-readme.patch). Then generate that table from the JSON, as the website already does.
2. Record framework versions, the Hyper commit and the trial count: [`fixes/02-trials-order-and-versions.patch`](./fixes/02-trials-order-and-versions.patch).
3. Pin exact versions in the runner instead of `latest`, `beta` and `rc`.
4. Publish the runner's output file unedited, and only update all frameworks together.
5. Drop "TechEmpower-compliant", or say which parts differ.
