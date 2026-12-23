#!/usr/bin/env bash
# CI only: installs Playwright's browsers and the system packages they need, also when Ubuntu's package server is slow.
#   scripts/ci-browsers.sh chromium [firefox webkit]
#
# Why: apt goes to the next mirror only when one FAILS. One that crawls (about 100 kB/s instead of 10 MB/s: 8 of 204 installations,
# 22 and 23 December 2026) used up the time limit of the job, and the browser tests were cut off although none had failed.
# How: the packages are downloaded first, without installing anything, within a limit. When the limit is over, the first mirror is
# taken off the runner's own list and the download goes on; what is complete already is kept. If that is not enough either, the
# job ends there and says why. The limits are for this download only, not for any test.
set -euo pipefail
[ $# -gt 0 ] || { echo "usage: scripts/ci-browsers.sh <browser>…" >&2; exit 2; }
mirrors="${CI_APT_MIRRORS:-/etc/apt/apt-mirrors.txt}"; first="${CI_FETCH_LIMIT:-120}"; second="${CI_FETCH_LIMIT_SECOND:-300}"
cli="${CI_PLAYWRIGHT_CLI:-node_modules/playwright/cli.js}"; node="$(command -v node)"
conf="$(mktemp)"; trap 'rm -f "$conf"' EXIT; echo 'APT::Get::Download-Only "true";' > "$conf"; chmod 644 "$conf"

# As root from the start: only root can stop the apt that root has started.
fetch() { local limit="$1"; shift; sudo env APT_CONFIG="$conf" timeout --kill-after=10 "$limit" "$node" "$cli" install-deps "$@"; }
why() { if [ "$1" = 124 ] || [ "$1" = 137 ]; then echo "not finished after $2 seconds"; else echo "ended with code $1"; fi; }

code=0; fetch "$first" "$@" || code=$?
if [ "$code" != 0 ]; then
  used="$(sed -n 1p "$mirrors" 2>/dev/null | cut -f1 || true)"
  echo "::warning title=Package server::Download of the system packages from ${used:-the first mirror}: $(why "$code" "$first"). Going on with the next mirror."
  if [ "$(grep -c . "$mirrors" 2>/dev/null || true)" -gt 1 ]; then sudo sed -i 1d "$mirrors"; fi # the runner's list: one mirror a line, the preferred one first
  code=0; fetch "$second" "$@" || code=$?
  if [ "$code" != 0 ]; then
    echo "::error title=Package server, not a test::The system packages for the browsers could not be downloaded ($(why "$code" "$second") at the second mirror). No test has run. Repeat this job."
    exit 1
  fi
fi
"$node" "$cli" install --with-deps "$@"
