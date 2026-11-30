# Roadmap

1. **Local foundation and engine:** real capture, comparison, authenticated dashboard, review and baseline lineage; validate continuously against a deterministic fixture.
2. **SaaS controls:** project API tokens with rotation/revocation/expiry, full membership administration, environment/test-case CRUD, retention deletion, usage quotas and stronger tenant defense in depth.
3. **CI:** Visora CLI, generic quality gates, GitHub Actions and Azure DevOps examples. Native GitHub App follows later.
4. **Cloud:** AWS CDK for ECS, isolated browser egress, SQS/DLQ, S3 signed artifacts, RDS, CloudFront, Secrets Manager and CloudWatch; managed OIDC provider sign-in and operational security checks.
5. **Billing:** Stripe test-mode Checkout and Portal, verified idempotent webhook reconciliation, subscription and usage plans. Live charging requires separate validation.

The first delivery does not mark the commercial MVP or cloud/billing milestones complete. Future features in AGENTS.md remain deferred.
