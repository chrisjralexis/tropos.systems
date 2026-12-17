#!/usr/bin/env bash
# C.9V §8.1: disposable, LOCAL rehearsal of consolidating the release branch into main. Nothing is pushed, no branch is
# moved, no tag is created. A throwaway worktree is created from <main-ref>, the release is applied by the chosen
# method, and the result is verified; the worktree is removed afterwards.
#   scripts/consolidation-rehearsal.sh [release-ref=origin/release/1.0] [main-ref=origin/main] [squash|merge]
set -euo pipefail
REL=${1:-origin/release/1.0}; MAIN=${2:-origin/main}; METHOD=${3:-squash}
ROOT=$(git rev-parse --show-toplevel); cd "$ROOT"
WT=$(mktemp -d "${TMPDIR:-/tmp}/tropos-consolidation-XXXX"); trap 'git worktree remove --force "$WT" >/dev/null 2>&1 || true' EXIT
REL_SHA=$(git rev-parse "$REL^{commit}"); MAIN_SHA=$(git rev-parse "$MAIN^{commit}"); REL_TREE=$(git rev-parse "$REL^{tree}")
ok() { printf 'PASS  %s\n' "$*"; }; bad() { printf 'FAIL  %s\n' "$*"; FAILED=1; }; FAILED=0
echo "release $REL = $REL_SHA (tree $REL_TREE)"; echo "main    $MAIN = $MAIN_SHA"; echo "method  $METHOD"
# 1–3. Divergence: main must be an ancestor of the release (nothing on main that the release lacks).
BEHIND=$(git rev-list --count "$REL..$MAIN"); AHEAD=$(git rev-list --count "$MAIN..$REL")
[ "$BEHIND" = 0 ] && ok "no unexpected divergence: release is $AHEAD ahead, 0 behind main" || bad "main has $BEHIND commit(s) the release lacks: rebase/merge review needed first"
git worktree add --detach "$WT" "$MAIN_SHA" >/dev/null 2>&1
MSG="release: consolidate Tropos 1.0.0-rc.1 into main (squash of $REL_SHA, tree $REL_TREE)"
if [ "$METHOD" = squash ]; then
  git -C "$WT" merge --squash "$REL_SHA" >/dev/null 2>&1
  git -C "$WT" -c user.name=rehearsal -c user.email=rehearsal@example.invalid commit -q -m "$MSG" -m "Source branch $REL at $REL_SHA; source tree $REL_TREE. Development history is preserved on the release branch and the phase branches."
else
  git -C "$WT" -c user.name=rehearsal -c user.email=rehearsal@example.invalid merge -q --no-ff -m "release: merge $REL ($REL_SHA) into main" "$REL_SHA" >/dev/null 2>&1
fi
NEW=$(git -C "$WT" rev-parse HEAD); NEW_TREE=$(git -C "$WT" rev-parse HEAD^{tree})
# 4. Source-tree equality.
[ "$NEW_TREE" = "$REL_TREE" ] && ok "resulting tree $NEW_TREE equals the release tree" || bad "resulting tree $NEW_TREE differs from release tree $REL_TREE"
# 5. Migration inventory: same files, same checksums.
A=$(git ls-tree -r "$REL_SHA" database/migrations | sort | sha256sum | cut -c1-16); B=$(git -C "$WT" ls-tree -r HEAD database/migrations | sort | sha256sum | cut -c1-16)
N=$(git -C "$WT" ls-tree --name-only HEAD database/migrations/ | grep -c '\.sql$')
[ "$A" = "$B" ] && ok "migration inventory identical ($N files, listing digest $A)" || bad "migration inventory differs"
# 6–7. Release manifest, versions, required-check inventory and generated documentation, from the resulting tree.
ln -s "$ROOT/node_modules" "$WT/node_modules"
( cd "$WT" && node scripts/check-versions.mjs --tag "v$(node -p "require('./release/compatibility.json').ecosystem.version")" ) && ok "versions, manifest and tag name consistent" || bad "version checks"
( cd "$WT" && node scripts/check-release-governance.mjs ) && ok "required-check inventory consistent (7 jobs)" || bad "governance check"
( cd "$WT" && node scripts/check-docs.mjs >/dev/null ) && ok "documentation links valid" || bad "documentation links"
# 9. Licence and provenance files present and unchanged.
for f in CONTRIBUTING.md SECURITY.md docs/sbom/licences.md docs/79-release-manifest-and-consolidation.md; do
  [ "$(git -C "$WT" rev-parse "HEAD:$f" 2>/dev/null)" = "$(git rev-parse "$REL_SHA:$f" 2>/dev/null)" ] && ok "provenance file unchanged: $f" || bad "provenance file missing or changed: $f"; done
# 10. Secret and sensitive-file review of the resulting tree.
( cd "$WT" && node scripts/check-secrets.mjs >/dev/null ) && ok "secret scan of the resulting tree: clean" || bad "secret scan"
SENS=$(git -C "$WT" ls-files | grep -E '(^|/)\.env($|\.)|\.pem$|\.key$|id_rsa|credentials\.json' | grep -vE '\.example$' || true)
[ -z "$SENS" ] && ok "no .env, key or credential files tracked" || bad "sensitive-looking files tracked: $SENS"
# 11. Build reproducibility (Core API bundle built twice from the resulting tree).
H1=$( cd "$WT/services/core-api" && node build.mjs >/dev/null 2>&1 && cat dist/server.mjs dist/cli.mjs | sha256sum | cut -c1-16 )
H2=$( cd "$WT/services/core-api" && rm -rf dist && node build.mjs >/dev/null 2>&1 && cat dist/server.mjs dist/cli.mjs | sha256sum | cut -c1-16 )
[ -n "$H1" ] && [ "$H1" = "$H2" ] && ok "Core API bundle reproducible ($H1)" || bad "Core API bundle differs between builds ($H1 / $H2)"
# 12. Schema compatibility: every migration from 0053 (which created schema_compat and declared 0051/0052) inserts its row.
MISSING=$(for f in $(git -C "$WT" ls-tree --name-only HEAD database/migrations/ | grep -E '/0(0(5[3-9]|[6-9][0-9])|[1-9][0-9]{2})_'); do git -C "$WT" show "HEAD:$f" | grep -q "INSERT INTO schema_compat" || echo "$f"; done)
[ -z "$MISSING" ] && ok "every migration from 0053 inserts its schema_compat row (0053 declares 0051 and 0052)" || bad "no schema_compat row: $MISSING"
echo "rehearsal commit (discarded): $NEW"
[ "$FAILED" = 0 ] && echo "consolidation rehearsal ($METHOD): all checks passed — 8. required CI must still run on the resulting main SHA after an approved merge" || { echo "consolidation rehearsal ($METHOD): FAILED"; exit 1; }
