# Security boundaries

## Implemented for the local slice

Authenticated API requests resolve identity and verify organization membership and permitted roles. Project descendants are accessed through their tenant-scoped parent. Local passwords are hashed; API signing and worker secrets are distinct generated random values. Worker operations require the separate secret and an unexpired, per-claim lease. Review version and baseline lineage checks prevent stale approvals; default-branch pull-request builds cannot promote a baseline. Signed PNG URLs expire and do not expose arbitrary filesystem paths. Worker uploads are bounded and decoded as PNG before persistence. Usage is generated from completed server-side jobs; failed and retried attempts are not fully metered in this slice.

Customer pages run in a separate resource-limited, unprivileged browser container. It has only an internal Docker network, no API credentials, no host-mounted files, and no external route. The worker context routes page requests through the egress proxy. The proxy validates each request, including redirect destinations, checks all DNS results, and connects to a checked IP to resist DNS rebinding. Public destinations allow ports 80 and 443; proxy HTTP requests allow GET/HEAD and HTTPS CONNECT allows 443. WebSockets, service workers, downloads, popups, and excess capture requests are restricted by capture configuration. HTTPS preserves certificate verification. Capture uses a fresh context with no imported cookies or credentials.

The trusted local fixture origin (`http://fixture:8080`) is allowed only in development. Its administrative mutation endpoint requires a secret which is not provided to the browser; normal capture cannot mutate it. Container secrets are in process environments and should not be shared through diagnostic dumps.

## Limits and remaining work

This is for a trusted developer's local computer. Local self-registration has no email verification or account recovery and must not be exposed publicly. OIDC verification is a foundation; provider provisioning and browser sign-in remain outstanding. The shared internal worker credential is intended for trusted local workers. PostgreSQL row-level security, distributed rate limits, production secret rotation, retention/deletion automation, container sandbox hardening and adversarial infrastructure testing, quotas, cloud egress policy, and dependency scanning remain required before commercial deployment. The Chromium application sandbox is not relied on as the security boundary; container and network isolation are essential.

Host-only worker execution lacks the container's network isolation and must be limited to the trusted deterministic fixture. Unit URL validation alone is not an SSRF boundary. Do not enable a public deployment by removing the production startup guard.
