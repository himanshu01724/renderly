FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/visual-worker/package.json packages/visual-worker/package.json
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY infrastructure/egress/package.json infrastructure/egress/package.json
RUN npm ci --workspace=@visora/web --include-workspace-root=false
COPY apps/web apps/web
RUN chown -R node:node /workspace
USER node
EXPOSE 5173
CMD ["npm", "run", "dev", "-w", "@visora/web", "--", "--host", "0.0.0.0"]
