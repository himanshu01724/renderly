# Database design

PostgreSQL is the Compose database. UUID identities, UTC timestamps, foreign keys, tenant/project indexes, transaction boundaries, and uniqueness constraints support the local workflow. SQLAlchemy models and the checked-in Alembic migration are authoritative. SQLite is used only for isolated API tests.

The first slice persists users, organizations, organization members, projects and their URL test configuration, builds, test execution leases/results, screenshots, visual diffs, baselines, reviews/comments, audit events and idempotent usage events. Baseline identity includes branch and the capture configuration fingerprint; approved artifacts remain immutable. Optimistic comparison versions and database locking serialize related review operations. Queue claim mutations are atomic and lease-bound.

Repository integrations, project tokens, subscription/billing state, broader environment/test-case management, and PostgreSQL row-level security are later migrations. Do not treat planned entities as implemented APIs.
