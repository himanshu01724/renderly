FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/visual-worker/package.json packages/visual-worker/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY infrastructure/egress/package.json infrastructure/egress/package.json
RUN npm ci --workspace=@visora/egress --include-workspace-root=false --omit=dev
COPY infrastructure/egress infrastructure/egress
USER node
EXPOSE 3128
CMD ["node", "infrastructure/egress/proxy.mjs"]
