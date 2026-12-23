# Tropos production image: Core API and worker (compiled JavaScript), Operations, Energy, Transition and
# Field web servers, and the Edge ingress.
# One image, one process per container (see deploy/compose.staging.yml). Built and smoke-tested in CI.
#   docker build -f deploy/Dockerfile --build-arg GIT_SHA=$(git rev-parse HEAD) -t tropos:<tag> .
#
# C.9.2.1 (SEC-C91-01 option B): the runtime is Google's distroless Node.js 22 image on Debian 13. It contains glibc,
# libssl, CA certificates, tzdata and the Node.js binary, and NO shell, package manager, perl, gzip, ncurses or systemd
# libraries: the packages behind the nine C.9.1 findings are simply absent. Both base images are pinned by digest, so a
# build is reproducible and a base update is a reviewed change (what is newer upstream: scripts/base-image-digests.mjs).
# Without a shell: health checks and the CLI run `node` directly (exec form); diagnostics use `node -e`.
ARG BUILD_IMAGE=node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e
ARG RUNTIME_IMAGE=gcr.io/distroless/nodejs22-debian13:nonroot@sha256:985b7a195968208e02e7af9713e0941b395b71a0cc861f218991076a73a28533
# C.9.3.1 (A14): Debian 13 image used ONLY to fetch Debian security updates for the packages the distroless base ships
# (deploy/os-patch.sh). Same Debian release as the runtime; pinned by digest. OS_PATCH=skip only where the Debian archive
# is unreachable (sandboxed development); such an image is marked "skipped" and the release dry run refuses it.
ARG PATCH_IMAGE=debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
ARG OS_PATCH=apply

FROM ${RUNTIME_IMAGE} AS runtime-base

FROM ${PATCH_IMAGE} AS ospatch
ARG OS_PATCH
COPY --from=runtime-base /var/lib/dpkg/status.d /base-status
COPY deploy/os-patch.sh /os-patch.sh
RUN OS_PATCH=${OS_PATCH} sh /os-patch.sh

FROM ${BUILD_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
COPY database ./database
COPY release ./release
COPY tools ./tools
COPY scripts ./scripts
# Optional build secret `extra_ca` (a PEM bundle) for build machines behind a TLS-intercepting proxy. Absent in CI and
# release builds; TLS verification is never disabled. Local: docker build --network host --secret id=extra_ca,src=<pem> …
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && npm ci --ignore-scripts \
 && npm run build -w tropos-operations -w @tropos/energy -w @tropos/transition -w @tropos/field -w @tropos/core-api \
 && mkdir -p /out/data/objects /out/node_modules \
 # Server-only production dependencies (REL-C91-02): the web servers use Node built-ins only and the API bundle inlines
 # the @tropos/* workspaces, so the runtime needs exactly the production dependency closure of @tropos/core-api, as
 # resolved from the lockfile (npm ls), and none of the Driver (Expo/React Native), front-end or test tooling.
 && npm ls --omit=dev --all --parseable --workspace @tropos/core-api | grep '/node_modules/' | grep -v '/node_modules/@tropos/' \
    | sed "s|^/app/||" | sort -u > /out/runtime-deps.txt \
 && xargs -a /out/runtime-deps.txt cp -a --parents -t /out \
 && test -d /out/node_modules/pg && test ! -e /out/node_modules/vitest && test ! -e /out/node_modules/react-native

FROM runtime-base
ARG GIT_SHA=dev
ARG RUNTIME_IMAGE
LABEL org.opencontainers.image.title="tropos" org.opencontainers.image.revision="${GIT_SHA}" \
      org.opencontainers.image.base.name="${RUNTIME_IMAGE}"
ENV NODE_ENV=production TROPOS_ENV=staging TROPOS_BUILD_SHA=$GIT_SHA MIGRATIONS_DIR=/app/database/migrations \
    PATH=/nodejs/bin:/usr/local/bin:/usr/bin:/bin
# Debian security updates for the base's own packages (or the "skipped" marker); see deploy/os-patch.sh.
COPY --from=ospatch /patch/ /
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/runtime-deps.txt ./runtime-deps.txt
COPY --from=build /app/package.json ./
COPY --from=build /app/database/migrations ./database/migrations
COPY --from=build /app/tools/bff.mjs /app/tools/edge-ingress.mjs ./tools/
COPY --from=build /app/services/core-api/package.json ./services/core-api/package.json
COPY --from=build /app/services/core-api/dist ./services/core-api/dist
COPY --from=build /app/apps/operations/package.json /app/apps/operations/server.mjs ./apps/operations/
COPY --from=build /app/apps/operations/dist ./apps/operations/dist
COPY --from=build /app/apps/energy/package.json /app/apps/energy/server.mjs ./apps/energy/
COPY --from=build /app/apps/energy/dist ./apps/energy/dist
# Tropos Transition web app: served only where the transition_mrv capability is approved (off by default).
COPY --from=build /app/apps/transition/package.json /app/apps/transition/server.mjs ./apps/transition/
COPY --from=build /app/apps/transition/dist ./apps/transition/dist
# Tropos Field Mobile (opt-in compose profile `field`); the Edge ingress above is the opt-in profile `edge`.
COPY --from=build /app/apps/field/package.json /app/apps/field/server.mjs ./apps/field/
COPY --from=build /app/apps/field/dist ./apps/field/dist
# Local object storage (demo and rehearsal only; staging and production require S3), owned by the runtime user.
COPY --from=build --chown=10001:10001 /out/data /data
# Non-root: a fixed uid/gid (10001) that owns nothing in /app, so the application cannot modify its own code.
USER 10001:10001
EXPOSE 4000 3000 5174 5176 5177 5178
# The distroless entrypoint is /nodejs/bin/node; it is cleared so `command: ["node", …]` (compose) works unchanged.
ENTRYPOINT []
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "services/core-api/dist/server.mjs"]
