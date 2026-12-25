#!/bin/sh
cd -- "$(dirname -- "$0")" || exit
exec bun bench.ts "$@"
