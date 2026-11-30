# Verification report — 2026-11-30

## Executed and passing

| Check | Result |
| --- | --- |
| `make check` (Node 24.22.3) | Web/shared/worker strict TypeScript, Ruff, strict Mypy all pass |
| `make test` | API 29, frontend 12, worker 33, proxy 5: 79 passing tests |
| `npm run build` | Vite production build and worker compilation pass |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 2 passing workflows, 59.4 seconds |
| `docker compose build …` and `docker compose up -d --no-build --wait` | All seven services start; API, database and worker health probes pass |
| `docker compose exec -T api alembic check` | No schema drift against PostgreSQL 17.12 |
| `docker compose exec -T browser node --input-type=module < tests/integration/browser-isolation.mjs` | Repeated captures: 0 changed pixels; 2 proxied private targets blocked; 3 direct targets unreachable |
| Desktop dark/light and mobile Chrome visual QA | Real signup and organization creation work; no observed JS page errors or horizontal overflow |

Total automated tests: **81 passing**. The browser isolation script adds infrastructure assertions beyond that count. Backend unit tests use isolated SQLite databases. End-to-end tests use the real Compose PostgreSQL database, remote pinned Playwright Chromium, worker and PNG storage.

## End-to-end evidence

The dashboard workflow registered a user, created an organization/project, captured the deterministic fixture, approved the NEW result, observed UNCHANGED, changed the fixture, observed CHANGED, exercised all comparison modes, approved the new revision, and observed UNCHANGED again. Current screenshot images were verified decoded in the browser. The fixture was reset to revision 1 after verification.

The second workflow completed two NEW builds before any approval, then submitted parallel approvals against PostgreSQL. Exactly one succeeded (200); one returned conflict (409); exactly one baseline was created. It also checked screenshot usage, unauthenticated access, cross-tenant project/build/artifact discovery denial, valid signed PNG retrieval, and tampered-signature denial.

The browser network check bypassed application URL filtering to exercise container/proxy boundaries directly. It confirmed proxy rejection of metadata/API destinations and absence of direct routes from the isolated browser to metadata, API and a public website. This is local verification, not a comprehensive penetration test or evidence of an AWS egress policy.

## Environment and observed limits

Host Python 3.12.1 and an isolated Node 24.22.3 runtime were used. The host's default Node 23 is unsupported; use `.nvmrc` with your version manager. The normal host Playwright Chromium download failed with network timeouts. UI E2E therefore used the installed Google Chrome channel; screenshot generation and reproducibility checks used the exact pinned Playwright 1.65.1 browser in Docker. CI installs the pinned test Chromium.

Pytest emits one upstream Starlette warning that the `httpx` TestClient adapter is deprecated in favor of `httpx2`. Tests pass; dependency migration is a follow-up compatibility task. No AWS/OIDC provider/Stripe account was provisioned and no public deployment or live billing was attempted.

## Files and phase status

- Foundation: root workspaces/lockfile, `.env.example`, generated ignored secrets, Makefile, Compose, Dockerfiles, API app/config/migration, web shell and CI workflow.
- Engine: `packages/visual-worker`, shared contracts, fixture, DNS-pinning proxy and isolated capture network.
- Review: API baseline/review services and dashboard comparison pages, audit and usage persistence, real integration tests.
- Documentation: README, architecture, API/database/security/deployment/roadmap and implementation plan.

The first local vertical slice is validated. The complete commercial MVP remains open: tokens/CLI/CI quality gate, full membership and test configuration administration, quotas and retention, managed OIDC browser login, S3/SQS/cloud deployment, telemetry and Stripe are subsequent milestones. Failed/retried screenshot attempts are not fully metered. Production startup remains deliberately blocked.
