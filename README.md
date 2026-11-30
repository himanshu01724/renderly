# Visora

**Visual confidence in every release.**

Visora is a visual regression testing platform. This first delivery implements a local, tenant-aware screenshot capture and review workflow. It is active development, not a production-ready SaaS deployment.

## Run locally

Prerequisites: Docker Desktop with Compose v2, Node.js 24 LTS, and Python 3.12+ for local development checks. Allocate at least 4 GB RAM to Docker. The first build downloads the pinned Playwright browser image.

```bash
make setup
make up
```

Open http://localhost:5173 and create a local development account (password at least 12 characters). Create an organization and a project using:

- Base URL: `http://fixture:8080`
- Route: `/`
- Readiness selector: `#ready`
- Viewport: 1280 × 800
- Threshold: 0.1 (% changed pixels)

Submit a build on `main`. Its first screenshot is `NEW`; open the result and approve it to create the first immutable baseline. Submit another build to see `UNCHANGED`.

The deterministic fixture is included for local verification. To change it without exposing its administrative token:

```bash
python3 scripts/fixture_variant.py 2
```

Submit another build to see `CHANGED`. Approve it, run again, and confirm `UNCHANGED`. Reset with `python3 scripts/fixture_variant.py 1`. Branch builds may use the default branch baseline as a fallback; approving a feature branch creates its own lineage. Pull-request builds cannot replace protected default-branch baselines.

```bash
make logs       # Ctrl-C stops log following
make down       # preserves the database and screenshots
```

API documentation: http://localhost:8000/docs. Health checks: `/health/live` and `/health/ready`.

## Verify

```bash
npm ci
python3 -m venv apps/api/.venv
apps/api/.venv/bin/pip install -r apps/api/requirements-dev.lock
make check
make test
npx playwright install chromium
make e2e        # requires the Compose stack running; uses the actual worker
```

If the browser download is unavailable and Google Chrome is installed, run `PLAYWRIGHT_CHANNEL=chrome make e2e`. Captures still use the pinned isolated Docker browser. To rerun the network isolation check:

```bash
docker compose exec -T browser node --input-type=module < tests/integration/browser-isolation.mjs
```

Secrets are generated into ignored `.env` with mode 0600. Do not commit it. The local auth adapter is enabled explicitly by Compose and is restricted to development. API and frontend ports bind to loopback. No cloud credentials are required.

## What is implemented

- React/TypeScript dashboard backed by real FastAPI APIs, with organization switching, project creation/configuration, build submission/history, and review.
- Local account authentication, managed OIDC JWT verification foundation, organization roles, tenant-scoped access checks, validated REST contracts, and OpenAPI.
- SQLAlchemy/PostgreSQL persistence with Alembic migrations, durable leased capture jobs, bounded retries, immutable PNG artifacts and short-lived signed retrieval.
- Isolated Chromium capture, fixed capture settings, readiness selectors, masks, Pixelmatch percentages and diff PNGs, versioned branch-aware baselines, approval/rejection, review/audit records, and screenshot usage.
- Comparison modes: side by side, overlay, before/after slider, diff, and zoom. Light/dark themes and responsive layouts.

## Boundaries

The PostgreSQL job queue and local filesystem storage are explicitly local adapters. Project configuration is currently read-only after creation in the dashboard (the API supports updates). Usage counts terminal completions; failed and retried attempts are not fully metered. SQS/S3, AWS CDK deployment, CLI/project-token lifecycle, full organization membership administration, retention automation, plan quotas, OpenTelemetry, and live Stripe billing remain subsequent milestones. OIDC provider registration/login UI and provider credentials are not provisioned. Non-development API startup fails closed until production storage/queue/egress adapters exist.

See [implementation plan](docs/implementation-plan.md), [architecture](docs/architecture.md), [security](docs/security.md), and [verification report](docs/verification.md) for details and executed checks.
