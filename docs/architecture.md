# Architecture

Visora starts with a modular FastAPI application and independently scalable Node capture workers. React queries typed REST endpoints; SQLAlchemy repositories check organization membership before accessing a project or its descendants. Alembic owns schema evolution.

## Local workflow

A build snapshots its test configuration and records a durable leased job in PostgreSQL. The worker claims the job through an authenticated internal endpoint, captures an immutable PNG, compares the approved branch baseline (falling back to the default branch), uploads current/diff artifacts, and completes the job. The server records usage once. Expired leases can retry up to the configured attempt limit. Late workers cannot overwrite a later lease's results.

An explicit authorized review checks the comparison version and current baseline lineage. Approval adds a new immutable baseline revision and review/audit records; rejection adds review/audit records without moving the baseline. Signed artifact URLs are short-lived bearer capabilities issued only after tenant authorization.

## Network boundaries

- `edge`: API and frontend only, for loopback port publication.
- `control` (internal): API, database, frontend, and worker. No exposed database or worker endpoint.
- `capture` (internal): browser, worker, egress proxy, and fixture. The browser has no external gateway and no API/database network membership.
- `outbound`: egress proxy only. Proxy resolves and validates all DNS answers, rejects non-public IPs, and connects to a validated literal IP.

Only loopback ports 5173 and 8000 are published. The local fixture origin is the sole explicit private-target exception. Remote Playwright server and worker versions match exactly.

## Production boundary

Local filesystem storage, database queue, local authentication, and development fixture exceptions must be replaced/disabled before deployment. Production startup is deliberately blocked. AWS S3/SQS/ECS/RDS, managed OIDC onboarding, billing and telemetry remain separate milestones; Compose is not an AWS architecture.
