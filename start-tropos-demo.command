#!/bin/bash
# Tropos owner launcher for macOS (C.9.6 §18.2, revised C.9.6.1 C961-11). Double-click in Finder (first time:
# right-click → Open). It runs the SAME safe steps as the terminal guide (docs/qa/c9.6-owner-setup-and-testing-guide.md):
#   1. the prerequisite check (looks only; changes nothing);
#   2. ONLY when dependencies are the sole problem — not installed, or not matching the committed lockfile — it offers
#      `npm ci` (exactly the committed lockfile), after you type y. Any other problem (old Node.js, wrong folder, a busy
#      port, a production profile …) stops here with the fixes listed; nothing is offered or installed;
#   3. `npm run demo --open` (synthetic data only), which opens the Experience Centre in your browser.
# It never accepts licences, never uses sudo, never installs other software, never restores or deletes your files and
# never stops programs it did not start. Close this window or press Ctrl+C to stop the demo.
cd "$(dirname "$0")" || exit 1
pause_exit() { read -r -p "$1 Press Return to close." _; exit "${2:-1}"; }
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node.js 22 LTS from https://nodejs.org, then double-click this file again."
  pause_exit ""
fi
node scripts/preflight.mjs
state=$(node scripts/preflight.mjs --launcher-state 2>/dev/null)
case "$state" in
  ready) ;;
  install|reinstall)
    echo
    if [ "$state" = "install" ]; then q="Install the project's dependencies now with 'npm ci' (exactly the committed lockfile, a few minutes)?"
    else q="Your installed dependencies do not match the committed lockfile. Reinstall them with 'npm ci' (replaces node_modules only)?"; fi
    read -r -p "$q [y/N] " yn
    if [ "$yn" != "y" ] && [ "$yn" != "Y" ]; then pause_exit "Nothing installed. Run 'npm ci' yourself when ready."; fi
    npm ci || pause_exit "npm ci failed (see above); nothing else was changed."
    node scripts/preflight.mjs --after-install || pause_exit "Fix the problems marked ✗ above, then run this again."
    ;;
  blocked) pause_exit "Fix the problems marked ✗ above (nothing was installed), then run this again." ;;
  *) pause_exit "The prerequisite check did not finish (see above); nothing was installed." ;;
esac
npm run demo -- --open
