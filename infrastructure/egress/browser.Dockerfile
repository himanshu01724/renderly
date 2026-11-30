# Browser/server and worker Playwright versions must remain identical.
FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS node-runtime
FROM mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/visual-worker/package.json packages/visual-worker/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY infrastructure/egress/package.json infrastructure/egress/package.json
RUN npm ci --workspace=@visora/visual-worker --workspace=@visora/shared-types --include-workspace-root=false --omit=dev
USER pwuser
EXPOSE 3000
CMD ["./node_modules/.bin/playwright", "run-server", "--host", "0.0.0.0", "--port", "3000"]
