# Local deployment

`make setup` generates fresh `.env` secrets; `make up` builds and starts Docker Compose. Docker Desktop must be running. All exposed ports bind to 127.0.0.1. PostgreSQL and artifacts use named volumes; `make down` preserves them. Deliberately deleting volumes deletes local data.

The API runs `alembic upgrade head` before starting. Its readiness probe checks database connectivity. Worker health reports polling freshness; execution failures are recorded in job/build state. Use `docker compose ps` and `docker compose logs --tail=100` to diagnose startup. Avoid printing environment variables or signed URLs into shared logs.

Node 24 is pinned in `.nvmrc` and Node containers; Playwright worker/server use 1.65.1. Python uses 3.12 and locked API requirements. Update browser/server/worker versions together and rerun deterministic capture checks after updates.

No AWS resources or public Sites deployment are created by this repository setup. Production startup is blocked until the S3/SQS adapters, managed OIDC onboarding, cloud egress isolation, secrets management, observability and deployment review are delivered. No payment credentials are required or billing enabled locally.
