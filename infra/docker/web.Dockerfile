# Imaginea de producție pentru aplicația web (Next.js, output standalone).
# Construiește din rădăcina repo-ului: docker build -f infra/docker/web.Dockerfile .

FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# `apps/` intră întreg (fără mobile, vezi .dockerignore), ca lockfile-ul să vadă toți membrii workspace-ului.
COPY apps apps
COPY packages packages
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "@montaro/web..."

ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @montaro/web build
# sharp (libvips, ~18 MB) servește doar `next/image`, pe care aplicația nu îl folosește încă; fără el
# imaginea rămâne sub bugetul de 250 MB. Un issue care adaugă `next/image` trebuie să îl readucă.
RUN find /repo/apps/web/.next/standalone/node_modules -depth \( -name '@img*' -o -name 'sharp*' \) \
        -exec rm -rf {} + || true

# Runtime-ul pornește `node` direct: scoatem npm, yarn, corepack și headerele ca imaginea să
# încapă în buget (sub 250 MB). Stratul final e aplatizat, ca fișierele șterse să nu rămână în istoric.
FROM node:24-alpine AS trim
RUN rm -rf /usr/local/lib/node_modules /usr/local/include /opt/yarn-* \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg \
        /usr/local/bin/corepack \
    && addgroup -S -g 10001 montaro \
    && adduser -S -u 10001 -G montaro -H -s /sbin/nologin montaro

FROM scratch AS runtime
COPY --from=trim / /
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=10001:10001 /repo/apps/web/.next/standalone ./
COPY --from=build --chown=10001:10001 /repo/apps/web/.next/static ./apps/web/.next/static
USER 10001:10001
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/"]
CMD ["node", "apps/web/server.js"]
