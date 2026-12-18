#!/usr/bin/env bash
# C.9.3.3: planned rolling restart (or rolling update to a new image) of the two API replicas, one at a time.
# Each replica receives SIGTERM: it reports not-ready for SHUTDOWN_DELAY_MS while still serving (HAProxy removes it
# after two failed checks), then drains in-flight requests and exits; it is started again and the script waits until
# it reports ready before touching the other replica. The worker and web servers are not restarted.
# C.9.4.10: a replica's own /readyz is not proof that HAProxy routes to it again. Before taking a replica down the script
# requires HAProxy to report the OTHER replica UP, and after a restart it waits until HAProxy reports the restarted one UP
# (read from the load balancer's loopback-only stats page inside its container).
#   COMPOSE="docker compose -p <project> -f deploy/compose.staging.yml …" scripts/rolling-restart.sh
#   (rolling UPDATE: set TROPOS_IMAGE to the new approved digest first; migrations must already be applied and the new
#    schema declared compatible with the running image, see docs/qa/c9.3-schema-compatibility-matrix.md)
set -euo pipefail
: "${COMPOSE:?set COMPOSE to the docker compose command for this deployment}"
READY_TIMEOUT="${READY_TIMEOUT:-120}"
log() { echo "$(date -u +%H:%M:%S) $*"; }
lb_server() { [ "$1" = api ] && echo a || echo b; }
# HAProxy's own view of a server (UP, DOWN, MAINT, …), from the stats CSV (column 18 = status).
lb_status() { $COMPOSE exec -T api-lb wget -qO- 'http://127.0.0.1:8404/stats;csv' 2>/dev/null | awk -F, -v s="$(lb_server "$1")" '$1=="replicas" && $2==s {print $18}'; }
lb_up() { [ "$(lb_status "$1")" = UP ]; }
ready() { $COMPOSE exec -T "$1" node -e "fetch('http://127.0.0.1:4000/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; }
for svc in api api-b; do
  other=$([ "$svc" = api ] && echo api-b || echo api)
  ready "$other" || { log "refusing: $other is not ready, restarting $svc would leave no replica"; exit 1; }
  lb_up "$other" || { log "refusing: HAProxy reports $other as '$(lb_status "$other")', not UP; restarting $svc would leave no routed replica"; exit 1; }
  log "restart $svc (stop: SIGTERM, grace from stop_grace_period)"
  $COMPOSE up -d --no-deps --force-recreate "$svc" >/dev/null
  for ((i = 0; i < READY_TIMEOUT; i++)); do ready "$svc" && break; sleep 1; done
  ready "$svc" || { log "$svc did not become ready within ${READY_TIMEOUT}s; stopping the roll (the other replica keeps serving)"; exit 1; }
  log "$svc ready; waiting for HAProxy to route to it again"
  for ((i = 0; i < READY_TIMEOUT; i++)); do lb_up "$svc" && break; sleep 1; done
  lb_up "$svc" || { log "HAProxy still reports $svc as '$(lb_status "$svc")' after ${READY_TIMEOUT}s; stopping the roll"; exit 1; }
  log "$svc back in the HAProxy pool (UP)"
done
log "rolling restart complete"
