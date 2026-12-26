# Run the review on your own machine

Works on macOS and Linux. You need git and any version of Bun: `bunx` fetches Bun 1.5.0, the version from the published run, without replacing yours.

## 1. Quick check, about 6 minutes

Builds everything and runs each script briefly. The numbers mean nothing, it only shows that nothing is broken.

```bash
bunx bun@1.5.0 scripts/run.ts quick
```

## 2. Real run, about 45 minutes

On a laptop, plug it in, turn off Low Power Mode and close other apps. Then don't use it until the run is done: the servers and the load client share the machine, so anything else you do changes the results.

```bash
bunx bun@1.5.0 scripts/run.ts
```

## Results

A full run adds a section to [README.md](./README.md) with your numbers next to the VM's. Running it again replaces that section.

The rest goes into `results/<machine>/`, for example `results/apple-m4/`:

- `report.md` has every table, plus the CPU, core count, RAM, OS and power source
- the `.json` files have the raw data and the specs

The report contains no user name or host name. The files directly in `results/` belong to the published tables and are not overwritten.

## What it downloads

All of it goes into `.work/`, which git ignores. Delete that folder to clean up.

- Hyper at the reviewed commit, and a copy with the patches from `fixes/`
- Elysia 1.4.34 and 2.0.0-rc.13
- the official bombardier 1.2.6 binary, checked against a fixed SHA-256

## Differences on macOS

- Private memory is not measured, so that column shows `n/a`. Total RSS is.
- Settings for connections, durations and trials are the same as on Linux.
