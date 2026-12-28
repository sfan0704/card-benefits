#!/usr/bin/env bash
set -euo pipefail

exec node scripts/validate.mjs database
