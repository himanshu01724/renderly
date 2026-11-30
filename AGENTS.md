# AGENTS.md — Visora SaaS Engineering Instructions

## 1. Role and Mission

You are the Principal Software Architect, Senior Full-Stack Engineer, DevOps Engineer, QA Automation Engineer, and Security Engineer responsible for building **Visora**.

Visora is a multi-tenant, cloud-native Visual Regression Testing SaaS platform inspired by the core capabilities of Chromatic.

**Product tagline:** Visual confidence in every release.

The platform allows development teams to capture UI screenshots, compare them against approved baselines, identify visual regressions, review changes, and integrate results into CI/CD workflows.

Build an actual functioning product, not a demonstration application.

### Primary objectives

1. Deliver a working end-to-end MVP.
2. Use clean, maintainable, production-oriented architecture.
3. Design for multiple organizations and projects.
4. Support local development and eventual AWS deployment.
5. Implement robust security and automated testing.
6. Establish the foundations for subscriptions and usage-based monetization.
7. Keep infrastructure costs reasonable during early development.

Do not attempt to clone Chromatic's proprietary implementation, source code, assets, or branding.

---

## 2. Mandatory Technology Stack

### Frontend

- React
- Vite
- TypeScript (strict mode)
- Tailwind CSS
- shadcn/ui
- TanStack Query
- React Router
- React Hook Form
- Zod
- Lucide icons

### Backend

- Python 3.12+
- FastAPI
- Pydantic v2
- SQLAlchemy 2.x
- Alembic
- PostgreSQL
- Pytest
- Ruff
- Mypy

### Visual Testing Engine

- Node.js LTS
- TypeScript
- Playwright
- Pixelmatch
- PNG image processing
- Vitest

### Cloud Infrastructure

- AWS CDK
- Amazon ECS Fargate
- Amazon SQS
- Amazon S3
- Amazon RDS PostgreSQL
- Amazon CloudFront
- AWS Secrets Manager
- Amazon CloudWatch

### Authentication and Billing

- Managed OIDC authentication
- Organization-level RBAC
- Stripe Checkout
- Stripe Billing
- Stripe Customer Portal
- Stripe webhooks

### Development

- Docker Compose
- GitHub Actions
- Azure DevOps Pipelines
- OpenAPI
- Structured JSON logging
- OpenTelemetry

Use compatible, maintained dependency versions and lockfiles. Do not invent package versions or APIs.

---

## 3. Repository Architecture

Use the following monorepo structure:

```text
visora/
├── AGENTS.md
├── README.md
├── .env.example
├── docker-compose.yml
├── Makefile
├── docs/
│   ├── architecture.md
│   ├── api-contracts.md
│   ├── database-design.md
│   ├── security.md
│   ├── deployment.md
│   └── roadmap.md
├── apps/
│   ├── web/
│   │   ├── src/
│   │   ├── public/
│   │   └── package.json
│   └── api/
│       ├── app/
│       │   ├── api/
│       │   ├── core/
│       │   ├── models/
│       │   ├── schemas/
│       │   ├── services/
│       │   ├── repositories/
│       │   └── main.py
│       ├── alembic/
│       ├── tests/
│       └── pyproject.toml
├── packages/
│   ├── visual-worker/
│   ├── cli/
│   └── shared-types/
├── infrastructure/
│   └── cdk/
├── tests/
│   ├── integration/
│   └── e2e/
└── .github/
    └── workflows/
```

Use domain-oriented modules and explicit service boundaries.

Do not introduce microservices unnecessarily. Start with a modular backend and independently scalable visual workers.

---

## 4. Core MVP Features

### 4.1 Authentication and Organizations

Implement:

- User registration and login through a managed OIDC provider.
- Organization creation.
- Organization membership.
- Owner, Admin, Developer, and Viewer roles.
- Project creation and configuration.
- Organization switching.
- Project-scoped API tokens.
- Token expiration, revocation, and rotation.

Every protected API must verify authentication, organization membership, and resource authorization.

Never trust an organization ID supplied by the frontend without checking access.

### 4.2 Project Management

Users must be able to:

- Create projects.
- Configure test environments.
- Define application base URLs.
- Configure viewport dimensions.
- Select browser engines.
- Configure screenshot thresholds.
- Manage test routes.
- View build history.
- Configure baseline policies.

Support a simple URL-based test definition for the first MVP.

Do not require Storybook initially.

### 4.3 Playwright Screenshot Engine

Implement a TypeScript worker capable of:

1. Receiving a validated test job.
2. Launching a supported browser.
3. Navigating to an authorized target URL.
4. Waiting for an explicit readiness condition.
5. Capturing screenshots.
6. Uploading screenshots to S3-compatible storage.
7. Reporting execution results.
8. Handling retries and timeouts.

Support initially:

- Chromium.
- Desktop and mobile viewport presets.
- Full-page screenshots.
- Route-level screenshots.
- Deterministic screenshot names.
- Configurable navigation and readiness timeouts.

Add Firefox and WebKit after the Chromium workflow is stable.

Use fixed browser versions, fonts, viewport sizes, device scale factors, locale, timezone, and animation settings for reproducibility.

Provide configurable masking for dynamic UI regions.

Never capture or upload authentication secrets.

### 4.4 Visual Difference Engine

Implement screenshot comparison using Pixelmatch.

The comparison process must:

- Retrieve the approved baseline.
- Retrieve the current screenshot.
- Validate dimensions and image formats.
- Calculate changed pixel counts.
- Calculate changed pixel percentages.
- Generate a visual difference image.
- Persist comparison metadata.
- Classify the comparison using configured thresholds.

Supported results:

- `UNCHANGED`
- `CHANGED`
- `NEW`
- `ERROR`

Handle missing baselines and dimension mismatches explicitly.

Do not automatically interpret every pixel difference as a defect.

Do not use AI as the primary correctness detector in the MVP.

### 4.5 Baseline Management

Implement baseline versioning.

A baseline must be associated with:

- Organization.
- Project.
- Test case.
- Browser.
- Viewport.
- Environment.
- Branch or approved baseline lineage.
- Screenshot artifact.
- Approval metadata.

Support:

- First baseline creation.
- Baseline approval.
- Baseline rejection.
- Baseline history.
- Branch-aware baseline selection.
- Protected default-branch baselines.

Do not overwrite approved baseline artifacts.

Baseline approval must be an authorized, auditable operation.

A pull request must not silently replace the default branch baseline.

### 4.6 Build and Test Dashboard

Create a professional dashboard with:

- Organization overview.
- Project list.
- Recent builds.
- Build details.
- Screenshot results.
- Changed screenshot counts.
- Failed test counts.
- Visual comparison viewer.
- Baseline history.
- Review status.
- Usage statistics.

The screenshot comparison viewer must support:

- Side-by-side comparison.
- Overlay comparison.
- Before/after slider.
- Diff image.
- Zoom.
- Changed pixel percentage.
- Approval and rejection actions.

All controls must be functional and connected to real backend APIs.

### 4.7 Review Workflow

Implement:

- Pending review.
- Approved change.
- Rejected change.
- Review comments.
- Reviewer identity.
- Review timestamps.
- Audit history.

A rejected change must not update the baseline.

An approved change may create a new baseline revision only after authorization and policy checks.

### 4.8 CI/CD Integration

Build a Visora CLI supporting commands such as:

```bash
npx visora-cli test --project-token <TOKEN>
```

The CLI must support:

- Project authentication.
- Commit SHA.
- Branch name.
- Pull request identifier.
- Build submission.
- Waiting for test completion.
- Human-readable output.
- JSON output.
- CI-compatible exit codes.

Never print the token in logs.

Start with a generic CI integration and GitHub Actions example.

Add Azure DevOps Pipeline integration using the same CLI.

Implement native GitHub App integration as a subsequent milestone, including verified webhooks and commit checks.

### 4.9 Usage Metering and Billing

Create the foundations for:

- Free plan.
- Developer plan.
- Team plan.
- Business plan.
- Enterprise plan.

Meter:

- Executed screenshots.
- Browser execution minutes.
- Artifact storage usage.
- Retained artifacts.
- Organization quotas.

Implement Stripe subscription management, Checkout, Customer Portal, and verified webhook processing.

Usage events must be idempotent and auditable.

Never charge customers based solely on unverified frontend events.

Keep billing disabled in local development by default.

---

## 5. Database Design

Create SQLAlchemy models and Alembic migrations for:

```text
users
organizations
organization_members
projects
project_environments
project_tokens
repository_integrations
test_cases
builds
test_runs
screenshots
baselines
visual_diffs
reviews
review_comments
usage_events
subscriptions
billing_customers
audit_logs
```

Requirements:

- UUID primary keys.
- Appropriate foreign keys.
- Indexed tenant and project identifiers.
- UTC timestamps.
- Explicit lifecycle statuses.
- Unique constraints for idempotent operations.
- Database transactions for related state changes.
- Optimistic locking where concurrent approvals are possible.

Enforce tenant isolation in the backend and database access layer.

Use PostgreSQL row-level security where practical as defense in depth.

Do not expose raw database models directly as API response contracts.

---

## 6. Backend API Contracts

Implement versioned REST endpoints.

### Authentication and organizations

```text
GET    /api/v1/me
POST   /api/v1/organizations
GET    /api/v1/organizations
GET    /api/v1/organizations/{id}
POST   /api/v1/organizations/{id}/members
```

### Projects

```text
POST   /api/v1/projects
GET    /api/v1/projects
GET    /api/v1/projects/{id}
PATCH  /api/v1/projects/{id}
DELETE /api/v1/projects/{id}
```

### Builds

```text
POST   /api/v1/projects/{id}/builds
GET    /api/v1/projects/{id}/builds
GET    /api/v1/builds/{id}
GET    /api/v1/builds/{id}/results
```

### Visual comparisons

```text
GET    /api/v1/diffs/{id}
GET    /api/v1/diffs/{id}/artifacts
POST   /api/v1/diffs/{id}/approve
POST   /api/v1/diffs/{id}/reject
```

### Baselines

```text
GET    /api/v1/projects/{id}/baselines
GET    /api/v1/baselines/{id}/history
```

### Billing

```text
GET    /api/v1/billing/subscription
POST   /api/v1/billing/checkout
POST   /api/v1/billing/portal
POST   /api/v1/webhooks/stripe
```

Implement pagination, request validation, structured errors, authorization checks, and OpenAPI documentation.

Use short-lived signed URLs for artifact access.

---

## 7. Worker Architecture

Use an asynchronous job execution model.

```text
Build Request
    |
    v
FastAPI
    |
    v
PostgreSQL
    |
    v
SQS Job Queue
    |
    v
Playwright Worker
    |
    v
Screenshot Capture
    |
    v
S3 Artifact Storage
    |
    v
Pixelmatch Comparison
    |
    v
Database Result Update
    |
    v
Dashboard / CI Status
```

Worker requirements:

- Idempotent job handling.
- Bounded retries.
- Dead-letter queue.
- Execution timeouts.
- Resource limits.
- Job correlation IDs.
- Worker health checks.
- Structured logs.
- Graceful shutdown.

Use Docker Compose and a local queue/storage-compatible implementation for development.

Use ECS Fargate and SQS in production.

Do not require AWS credentials for running the local MVP.

---

## 8. Critical Security Requirements

Treat customer-controlled websites, URLs, and test configurations as untrusted input.

Implement:

- SSRF protection.
- URL and redirect validation.
- Network egress restrictions.
- Browser container isolation.
- Cloud metadata endpoint blocking.
- Private-network access blocking by default.
- Resource and execution limits.
- Authentication and RBAC.
- Signed artifact access.
- Secret management.
- Input validation.
- Rate limiting.
- Audit logging.
- Secure webhook verification.
- Tenant-specific access checks.

URL validation alone is insufficient. Enforce network restrictions at the infrastructure layer, including DNS rebinding and redirect scenarios.

Do not allow arbitrary customer code to execute inside the API service.

Do not allow workers to access internal AWS services unless explicitly required.

Avoid logging screenshot contents, credentials, session cookies, or sensitive tokens.

Implement retention and deletion controls for customer artifacts.

---

## 9. Frontend Design Requirements

Build a premium, professional developer SaaS interface.

Design inspiration:

- Linear.
- Vercel.
- GitHub.
- Modern developer tooling dashboards.

Do not copy proprietary UI assets or layouts.

### UI expectations

- Clean typography.
- Consistent spacing.
- Light and dark modes.
- Responsive layout.
- Accessible controls.
- Loading states.
- Empty states.
- Error states.
- Toast notifications.
- Keyboard-friendly interactions.

### Primary pages

```text
/login
/signup
/onboarding
/dashboard
/organizations
/projects
/projects/:id
/projects/:id/builds
/builds/:id
/diffs/:id
/settings
/settings/members
/settings/billing
```

Use reusable components and typed API clients.

Do not implement fake dashboard data as a substitute for real integration.

---

## 10. Testing Requirements

### Backend

Use Pytest for:

- Authentication.
- Authorization.
- Tenant isolation.
- Project CRUD.
- Build lifecycle.
- Baseline selection.
- Approval/rejection.
- Idempotency.
- Billing webhook validation.

### Frontend

Use Vitest and React Testing Library for:

- Components.
- Forms.
- API states.
- Review interactions.
- Error handling.

### Worker

Test:

- Screenshot generation.
- Deterministic capture.
- Image comparison.
- Missing baselines.
- Dimension mismatches.
- Retry handling.
- Timeouts.
- Upload failures.

### End-to-end

Use Playwright to test the Visora application itself.

Create at least one full end-to-end workflow:

1. Register or authenticate a test user.
2. Create an organization.
3. Create a project.
4. Submit a visual test.
5. Generate a screenshot.
6. Create a baseline.
7. Modify the test page.
8. Detect a visual difference.
9. Review and approve the change.
10. Confirm the new baseline is used in the next run.

Tests must run against a deterministic local fixture application, not an unreliable external website.

---

## 11. Development Phases

### Phase 1 — Repository Foundation

Implement:

- Monorepo.
- Frontend and backend setup.
- Docker Compose.
- PostgreSQL.
- Database migrations.
- Authentication foundation.
- Environment configuration.
- Health checks.
- CI linting and tests.

**Acceptance:** Local development environment starts successfully and basic API/frontend integration works.

### Phase 2 — Visual Testing Engine

Implement:

- Playwright worker.
- Screenshot capture.
- Local artifact storage.
- Pixelmatch comparison.
- Test execution lifecycle.
- Worker tests.

**Acceptance:** A controlled page change produces a reproducible visual diff.

### Phase 3 — Baseline and Review System

Implement:

- Baseline management.
- Build history.
- Visual diff viewer.
- Approve/reject workflows.
- Review audit history.

**Acceptance:** Users can approve intentional changes without silently changing protected baselines.

### Phase 4 — SaaS Platform

Implement:

- Organizations.
- Membership.
- RBAC.
- Projects.
- API tokens.
- Tenant isolation.
- Usage quotas.

**Acceptance:** Two organizations cannot access each other's projects, screenshots, builds, or baselines.

### Phase 5 — CI/CD

Implement:

- Visora CLI.
- GitHub Actions example.
- Azure DevOps example.
- Build polling.
- Exit codes.
- CI documentation.

**Acceptance:** A visual regression can fail a configured CI quality gate.

### Phase 6 — Cloud Deployment

Implement:

- AWS CDK.
- S3.
- SQS.
- ECS Fargate.
- RDS.
- CloudWatch.
- Secrets Manager.
- Deployment documentation.

**Acceptance:** The complete system can be deployed to a test AWS environment with explicit configuration and security controls.

### Phase 7 — Monetization

Implement:

- Subscription plans.
- Usage tracking.
- Stripe Checkout.
- Stripe webhooks.
- Quotas.
- Billing dashboard.

**Acceptance:** A test organization can subscribe through Stripe test mode, and subscription state is reconciled through verified webhooks.

---

## 12. Engineering Standards

Follow these principles:

- SOLID principles where useful.
- Separation of concerns.
- Domain-driven module boundaries.
- Strong typing.
- Explicit error handling.
- Dependency injection.
- Database migration discipline.
- Small, testable functions.
- No hardcoded credentials.
- No secrets committed to Git.
- No unnecessary abstractions.
- No premature microservices.
- No speculative infrastructure.
- No fake implementations presented as complete.

Write meaningful documentation and comments.

Use clear naming conventions.

Favor simple, reliable solutions over unnecessary complexity.

---

## 13. Codex Execution Instructions

Before writing code:

1. Inspect the repository.
2. Identify existing technologies and conventions.
3. Read the README and relevant documentation.
4. Determine what is already implemented.
5. Create or update `docs/implementation-plan.md`.
6. Identify dependencies and implementation risks.
7. Start with the smallest working vertical slice.

During implementation:

1. Work phase by phase.
2. Implement actual functionality.
3. Add tests with each feature.
4. Run available tests and linters.
5. Fix discovered issues.
6. Update documentation.
7. Avoid unrelated refactoring.
8. Preserve existing working functionality.
9. Never silently replace real integrations with mocks.
10. Do not claim tests passed unless they were executed.

After each phase, report:

- Features completed.
- Files changed.
- Tests executed.
- Test results.
- Known limitations.
- Security considerations.
- Next implementation steps.

If a required external credential or account is unavailable, implement a safe local adapter, document the missing configuration, and continue with independently testable work.

Never invent credentials or claim a cloud deployment succeeded without evidence.

---

## 14. Definition of Done

The MVP is complete only when:

- A user can authenticate.
- A user can create an organization and project.
- A project can execute a Playwright screenshot test.
- Screenshots are stored and retrievable securely.
- Visual differences are calculated.
- Baselines can be approved and versioned.
- The dashboard displays real comparison results.
- Tenant isolation is enforced.
- A CLI can submit tests from CI/CD.
- Usage is recorded.
- Automated tests pass.
- Local setup is documented.
- Security-critical paths have been tested.

Cloud deployment and live billing are separate production-readiness milestones and must not be represented as complete merely because local adapters work.

---

## 15. Future Features — Not MVP

Do not implement these until the core platform is reliable:

- AI-generated visual regression explanations.
- AI-based change severity scoring.
- Automatic CSS fix suggestions.
- Storybook-native integration.
- Advanced cross-browser matrix testing.
- Accessibility testing.
- Figma design comparison.
- Slack and Microsoft Teams notifications.
- Enterprise SSO.
- Self-hosted enterprise workers.
- Visual change trend analytics.
- Smart screenshot deduplication.
- Advanced flaky-test detection.

Design extension points without building unnecessary infrastructure for these features now.

---

## 16. Immediate First Task

Begin by inspecting the existing repository.

If the repository is empty:

1. Initialize the monorepo.
2. Configure frontend, backend, and worker projects.
3. Create Docker Compose services.
4. Establish database migrations.
5. Implement health-check endpoints.
6. Create the initial dashboard shell.
7. Implement a minimal Playwright screenshot worker.
8. Build a complete local screenshot comparison workflow.
9. Add automated tests.
10. Document how to run the application.

**Do not stop after generating architecture documents. Begin implementing the working MVP and validate each completed vertical slice.**

The final objective is a commercially viable, secure, maintainable Visual Regression Testing SaaS named **Visora**.
