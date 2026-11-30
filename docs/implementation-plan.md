# Visora implementation plan

## Repository inspection

The initial repository contains AGENTS.md and CODEX.md only. There is no existing application, README, dependency manifest, or Git history to preserve.

## First delivery: local capture and review vertical slice

1. Foundation: initialize the requested monorepo, strict TypeScript workspaces, Python 3.12 FastAPI API, SQLAlchemy models and Alembic migration, PostgreSQL Compose service, configuration, health checks, and CI.
2. Application: authenticated local development adapter and OIDC verification foundation; tenant-scoped organizations/projects; URL test configuration; durable leased jobs; immutable artifacts; builds, comparisons, authorized baseline approvals/rejections, audit and idempotent usage records.
3. Engine: isolated Playwright Chromium capture, readiness and masking, PNG/Pixelmatch comparison, bounded retries, signed artifact retrieval, and deterministic fixture.
4. Interface: real API-backed organization/project/build views and comparison review with side-by-side, overlay, slider, diff, and zoom.
5. Verification: Python auth/tenant/review/lease tests, worker comparison/security tests, TypeScript checks, frontend tests, and a real local capture-change-approve-capture end-to-end check.
6. Documentation: exact setup and verification commands, implemented boundaries, security controls, and remaining phases.

## Shared first-slice API contract

- All API endpoints start /api/v1. JSON fields use snake_case. UUIDs are strings; timestamps ISO UTC.
- Auth: POST /auth/register {email,password,name}; POST /auth/login {email,password} -> {access_token,token_type,user}; GET /me. Local adapter enabled only explicitly in development, not production. Bearer authentication.
- Organizations: GET -> array; POST {name} -> organization; fields id,name,created_at. Membership role OWNER/ADMIN/DEVELOPER/VIEWER.
- Projects: GET ?organization_id= -> array; POST {organization_id,name,base_url,route,viewport_width,viewport_height,threshold,ready_selector,mask_selectors,default_branch}; fields include id and configuration. Initial project creates one URL test case.
- Builds: POST /projects/{id}/builds {branch,commit_sha?,pull_request?,idempotency_key?}; GET /projects/{id}/builds -> array; GET /builds/{id}; GET /builds/{id}/results -> array. Build fields id,project_id,branch,commit_sha,status,created_at,changed_count,error_count,total_count. Status QUEUED/RUNNING/COMPLETED/ERROR.
- Diff: id,build_id,status NEW/UNCHANGED/CHANGED/ERROR,changed_pixels,changed_percentage,review_status PENDING/APPROVED/REJECTED,error,version. GET /diffs/{id}; GET /diffs/{id}/artifacts -> {baseline: URL|null,current: URL|null,diff: URL|null}. POST approve/reject {version,comment?}.
- Baselines: GET /projects/{id}/baselines; GET /baselines/{id}/history. GET /organizations/{id}/usage -> {screenshots,browser_minutes,storage_bytes}.
- Worker internal endpoints use a separate X-Worker-Token. POST /internal/jobs/claim -> null or job {id,lease_token,attempt,build_id,diff_id,url,viewport_width,viewport_height,threshold,ready_selector,mask_selectors,baseline_url,navigation_timeout_ms,readiness_timeout_ms}; job lease permits POST /internal/jobs/{id}/artifacts/{current|diff} binary image/png -> artifact metadata; POST /internal/jobs/{id}/complete {lease_token,status,changed_pixels,changed_percentage,error?,duration_ms}; POST /internal/jobs/{id}/fail {lease_token,error}. Lease token sent in X-Lease-Token on upload. Bounded payloads and PNG validation required.
- Baseline URL can be absolute or relative; worker resolves against API base. Internal paths below /api/v1/internal.

## Dependencies and risks

Resolve packages through real registries and commit lockfiles. Host has Python 3.12 and Node 23 (not LTS); use an installed/downloaded LTS runtime for validation if available and pin supported LTS in containers. Docker availability must be checked. No external OIDC/AWS/Stripe credentials supplied. Do not represent local adapters as cloud integration completion. PostgreSQL is authoritative for Compose; SQLite may be used only for isolated tests and an explicitly documented host-only quick start. Browser egress requires isolation plus a validating DNS-pinning proxy, not URL checks alone. Production deployment remains blocked until the cloud egress architecture is implemented and reviewed.

## Deferred phases

Project token lifecycle and CI CLI, full membership administration, multiple test cases/environments, retention automation, production OIDC onboarding, SQS/S3 adapters, AWS CDK, and verified Stripe billing follow this first slice. Record any narrower delivery accurately; the full commercial MVP is not complete until AGENTS.md's definition of done passes.

## Progress

- Inspection complete; implementation starting.

## First delivery results (2026-11-30)

- Foundation, capture and review vertical slice implemented and running in Docker Compose.
- All 79 unit tests plus 2 real end-to-end workflows pass (81 total); strict checks and production builds pass.
- PostgreSQL migration has no drift. Concurrent approvals serialize correctly. Tenant API isolation and signed artifact rejection verified.
- Exact pinned Chromium repeatability yields 0 changed pixels. Proxy and direct-network isolation checks pass.
- Dashboard validated in desktop dark/light and mobile Chrome. Local app available at http://localhost:5173.
- A dedicated edge network is required for API/frontend loopback port publication; browser remains on the internal capture network only.
- Managed OIDC verification exists; local adapter supplies developer onboarding. No cloud/billing/CLI milestone is represented as complete.
- Remaining limitations and commands are recorded in README and docs/verification.md.
