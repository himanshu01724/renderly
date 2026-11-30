# REST API

The running API's `/docs` and `/openapi.json` are the authoritative request/response schemas. All domain endpoints are versioned below `/api/v1` and use snake_case JSON. Protected APIs require `Authorization: Bearer …` and authorize tenant access. Collection endpoints accept bounded pagination where supported; do not assume unbounded list responses.

Implemented families: local `/auth/register` and `/auth/login`; `/me`; organizations and membership; projects; project builds and build results; comparisons, signed artifact URLs and approve/reject; baseline history; organization usage; and authenticated internal worker claim/upload/complete/fail.

Review writes require the current comparison `version` and may include a comment. `409` means the review or baseline context changed; reload before retrying. `404` is also used for inaccessible tenant resources. Build submission supports an idempotency key. Only completed valid uploads can become approved baseline artifacts. Artifacts are immutable and accessed through expiring signed URLs.

Billing and project API token endpoints are not part of this first delivery. Worker endpoints are internal transport, not customer integration APIs.
