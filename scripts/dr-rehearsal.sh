#!/usr/bin/env bash
# C.9.2.4: coordinated backup and restore of the CONTAINER stack (database + object storage + non-secret configuration)
# into a separate, disposable compose project, with verification. Local rehearsal only (synthetic data; the local
# PostgreSQL stand-in and the local object volume). Staging uses the provider's PITR and bucket versioning plus
# scripts/db-backup.sh and scripts/objects-backup.sh (docs/42); the verification below is the same.
#   scripts/dr-rehearsal.sh backup  <source-project> <out-dir>
#   scripts/dr-rehearsal.sh restore <out-dir> <restore-project>
#   scripts/dr-rehearsal.sh verify  <out-dir> <restore-project>
# It restores with pg_restore itself and does NOT put the copy into recovery mode, so it is never a way to bring back a system that people use: that is
# scripts/db-restore.sh (docs/58 §3).
# Needs TROPOS_IMAGE (the same approved image the source ran) and the rehearsal env file (deploy/smoke.env).
set -euo pipefail
mode="${1:?backup|restore|verify}"; shift
FILES=(--env-file deploy/smoke.env -f deploy/compose.staging.yml -f deploy/compose.staging.local.yml -f deploy/compose.smoke.yml)
HELPER=postgres:16            # has pg_dump, pg_restore, tar and sha256sum; never part of a deployment
sha() { sha256sum "$1" | cut -d' ' -f1; }
counts_sql="SELECT json_build_object('tenants',(SELECT count(*) FROM tenants),'users',(SELECT count(*) FROM users),'memberships',(SELECT count(*) FROM memberships),
  'documents',(SELECT count(*) FROM documents),'stored_documents',(SELECT count(*) FROM documents WHERE state='stored' AND deleted_at IS NULL),
  'audit_events',(SELECT count(*) FROM audit_events),'max_audit_id',(SELECT coalesce(max(id),0) FROM audit_events),'security_events',(SELECT count(*) FROM security_events),
  'energy_sites',(SELECT count(*) FROM energy_sites),'subscriptions',(SELECT count(*) FROM subscriptions),'jobs',(SELECT count(*) FROM jobs),
  'migrations',(SELECT count(*) FROM schema_migrations),'schema',(SELECT max(name) FROM schema_migrations),
  'rls_tables',(SELECT count(*) FROM pg_class WHERE relrowsecurity AND relkind='r'))"

case "$mode" in
backup)
  src="${1:?source project}"; out="${2:?out dir}"; mkdir -p "$out"
  t0=$(date -u +%s); echo "backup point (RPO reference): $(date -u -d @"$t0" +%FT%TZ)"
  # 1. Database FIRST, then objects: objects are immutable and written before their rows commit, so every row in the
  #    dump has its object; objects newer than the dump are harmless orphans.
  docker exec "$src-db-1" pg_dump -U postgres -d tropos -Fc > "$out/db.dump"
  docker exec "$src-db-1" psql -U postgres -d tropos -tAc "$counts_sql" > "$out/db-counts.json"
  # 2. Uploaded documents, inspection evidence and report files (all in the object store), with a per-object manifest.
  docker run --rm --network none -v "${src}_objects:/data:ro" -v "$(realpath "$out"):/out" "$HELPER" \
    sh -c 'cd /data && find . -type f -print0 | sort -z | xargs -0 -r sha256sum > /out/objects.manifest && tar -czf /out/objects.tar.gz --numeric-owner .'
  # 3. Non-secret configuration: what Docker ran (image digest/tag, pinned settings), with every secret value redacted.
  TROPOS_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$src-api-1")" docker compose -p "$src" "${FILES[@]}" config --format json \
    | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c=JSON.parse(s);const red=/PASSWORD|SECRET|TOKEN|KEY|DATABASE_URL|PG_CA_CERT/;
        for(const v of Object.values(c.services||{}))for(const k of Object.keys(v.environment||{}))if(red.test(k))v.environment[k]='<redacted>';
        process.stdout.write(JSON.stringify(c,null,2))})" > "$out/config.redacted.json"
  node -e "const f=require('fs'),c=require('crypto'),h=p=>c.createHash('sha256').update(f.readFileSync(p)).digest('hex');
    const m={createdAt:new Date($t0*1000).toISOString(),source:'$src',image:'$(docker inspect --format '{{.Image}}' "$src-api-1")',
      counts:JSON.parse(f.readFileSync('$out/db-counts.json','utf8')),objects:f.readFileSync('$out/objects.manifest','utf8').split('\n').filter(Boolean).length,
      files:Object.fromEntries(['db.dump','objects.tar.gz','objects.manifest','config.redacted.json','db-counts.json'].map(n=>[n,{bytes:f.statSync('$out/'+n).size,sha256:h('$out/'+n)}]))};
    f.writeFileSync('$out/backup-manifest.json',JSON.stringify(m,null,2));console.log(JSON.stringify({objects:m.objects,counts:m.counts}))"
  echo "backup took $(( $(date -u +%s) - t0 ))s → $out"
  ;;
restore)
  out="${1:?out dir}"; dst="${2:?restore project}"; t0=$(date -u +%s)
  # Integrity of the backup set BEFORE anything is restored.
  node -e "const f=require('fs'),c=require('crypto'),m=require('$(realpath "$out")/backup-manifest.json');
    for(const [n,e] of Object.entries(m.files)){const h=c.createHash('sha256').update(f.readFileSync('$out/'+n)).digest('hex');if(h!==e.sha256){console.error('backup file changed: '+n);process.exit(1)}}
    console.log('backup set intact ('+Object.keys(m.files).length+' files)')"
  docker compose -p "$dst" "${FILES[@]}" up -d --no-build db
  for i in $(seq 1 60); do docker exec "$dst-db-1" pg_isready -h 127.0.0.1 -U postgres -d tropos >/dev/null 2>&1 && break; sleep 2; done
  # Roles are cluster-wide, not in the dump: the request role must exist before grants are restored (as db-restore.sh
  # and deploy/managed-db-setup.sql do for managed PostgreSQL). The target database must be EMPTY.
  test "$(docker exec "$dst-db-1" psql -U postgres -d tropos -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")" = 0 \
    || { echo "target database is not empty: refusing"; exit 1; }
  docker exec "$dst-db-1" psql -U postgres -d tropos -qc "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='tropos_app') THEN CREATE ROLE tropos_app NOLOGIN; END IF; END \$\$; GRANT tropos_app TO tropos_owner;"
  docker exec -i "$dst-db-1" pg_restore -U postgres -d tropos --exit-on-error --no-owner --role=tropos_owner < "$out/db.dump"
  # Counts at rest, BEFORE the application starts (a running worker immediately schedules new jobs).
  docker exec "$dst-db-1" psql -U postgres -d tropos -tAc "$counts_sql" > "$out/restored-counts.json"
  docker volume create "${dst}_objects" >/dev/null
  docker run --rm --network none -v "${dst}_objects:/data" -v "$(realpath "$out"):/in:ro" "$HELPER" \
    sh -c 'cd /data && tar -xzf /in/objects.tar.gz --numeric-owner && sha256sum --quiet -c /in/objects.manifest && echo "objects restored and every hash matches"'
  docker compose -p "$dst" "${FILES[@]}" up -d --no-build
  for i in $(seq 1 120); do curl -sf http://127.0.0.1:4000/readyz >/dev/null && curl -sf http://127.0.0.1:4010/readyz >/dev/null && break; sleep 2; done
  curl -s http://127.0.0.1:4000/readyz; echo
  echo "RESTORE_SECONDS=$(( $(date -u +%s) - t0 ))"
  ;;
verify)
  out="${1:?out dir}"; dst="${2:?restore project}"
  node -e "const a=require('$(realpath "$out")/db-counts.json'),b=require('$(realpath "$out")/restored-counts.json');
    const diff=Object.keys(a).filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));
    console.log('database counts: '+Object.keys(a).length+' compared, '+(diff.length?'DIFFER: '+diff.map(k=>k+' '+a[k]+'→'+b[k]).join(', '):'all equal'));process.exit(diff.length?1:0)"
  # Every stored document row has its object, and the object's hash equals the hash recorded at upload.
  docker run --rm --network "${dst}_backend" -v "$PWD/scripts/backup-verify.mjs:/app/scripts/backup-verify.mjs:ro" -v "${dst}_objects:/objects:ro" \
    "$(docker inspect --format '{{.Config.Image}}' "$dst-api-1")" node scripts/backup-verify.mjs "postgres://tropos_owner:$(sed -n 's/^POSTGRES_PASSWORD=//p' deploy/smoke.env)@db:5432/tropos" /objects
  # Roles and permissions survived (no superuser login role, request role cannot log in or bypass RLS).
  docker exec "$dst-db-1" psql -U postgres -d tropos -tAc "SELECT rolname||' super='||rolsuper||' bypassrls='||rolbypassrls||' login='||rolcanlogin FROM pg_roles WHERE rolname IN ('tropos_owner','tropos_app') ORDER BY 1"
  ;;
*) echo "unknown mode $mode"; exit 2 ;;
esac
