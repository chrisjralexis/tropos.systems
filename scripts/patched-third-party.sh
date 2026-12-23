#!/usr/bin/env bash
# C.10.8, option for OA-42 (CVE-2026-124747 in BusyBox): build a pinned Alpine image again with Alpine's corrected
# packages and prove that nothing else changed. Publishes nothing.
#   scripts/patched-third-party.sh <pinned base image> <local tag> [evidence dir]
# Exit 1 when a package other than the three changed, when the start settings differ, or when a high or critical finding is left.
set -euo pipefail
BASE="${1:?pinned base image, by digest}"; TAG="${2:?local tag, e.g. tropos-haproxy:patched}"; OUT="${3:-$(mktemp -d)}"
TRIVY="${TRIVY:-aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb}"
[[ "$BASE" =~ @sha256:[0-9a-f]{64}$ ]] || { echo "the base must be named by digest"; exit 2; }
mkdir -p "$OUT"
docker image inspect "$BASE" >/dev/null 2>&1 || docker pull -q "$BASE" >/dev/null
user=$(docker image inspect --format '{{.Config.User}}' "$BASE")
docker build -q --build-arg "BASE=$BASE" --build-arg "BASE_USER=${user:-root}" -t "$TAG" - < deploy/Dockerfile.alpine-update >/dev/null
packages() { docker run --rm --network none --entrypoint cat "$1" /lib/apk/db/installed | awk '/^P:/{p=substr($0,3)} /^V:/{v=substr($0,3)} /^$/{print p" "v}' | sort; }
packages "$BASE" > "$OUT/packages-before.txt"; packages "$TAG" > "$OUT/packages-after.txt"
diff "$OUT/packages-before.txt" "$OUT/packages-after.txt" > "$OUT/packages.diff" || true
echo "changed packages:"; sed -n 's/^[<>]/  &/p' "$OUT/packages.diff"
other=$(sed -n 's/^[<>] //p' "$OUT/packages.diff" | cut -d' ' -f1 | sort -u | grep -vxE 'busybox|busybox-binsh|ssl_client' || true)
[ -z "$other" ] || { echo "FAIL  other packages changed: $other"; exit 1; }
settings() { docker image inspect --format '{{json .Config.Entrypoint}} {{json .Config.Cmd}} {{json .Config.Env}} {{json .Config.ExposedPorts}} {{json .Config.StopSignal}} {{json .Config.WorkingDir}} {{if .Config.User}}{{.Config.User}}{{else}}root{{end}}' "$1"; }
[ "$(settings "$BASE")" = "$(settings "$TAG")" ] || { echo "FAIL  the start settings differ"; settings "$BASE"; settings "$TAG"; exit 1; }
echo "PASS  only BusyBox's three packages can have changed; user, entrypoint, command, environment and ports are the same"
trivy() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock ${TRIVY_ARGS:-} "$TRIVY" image --quiet "$@"; }
trivy --severity HIGH,CRITICAL --format json "$TAG" > "$OUT/scan.json"
trivy --format cyclonedx "$TAG" > "$OUT/sbom.cdx.json"
node -e '
  const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")),v=(r.Results||[]).flatMap(x=>x.Vulnerabilities||[]);
  for(const x of v)console.log("  "+x.Severity+" "+x.VulnerabilityID+" "+x.PkgName+" "+x.InstalledVersion+" → "+(x.FixedVersion||"no correction"));
  const n=(JSON.parse(require("fs").readFileSync(process.argv[2],"utf8")).components||[]).length;
  console.log((v.length?"FAIL":"PASS")+"  "+v.length+" high or critical finding(s); SBOM with "+n+" components");process.exit(v.length||!n?1:0)' "$OUT/scan.json" "$OUT/sbom.cdx.json"
