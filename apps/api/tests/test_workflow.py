import io
from datetime import timedelta

import jwt
import pytest
from PIL import Image
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.models import Baseline, Job, UsageEvent, now

WORKER = {"X-Worker-Token": "test-worker-secret-that-is-at-least-32-bytes"}


def account(client, email="owner@example.test"):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "a-long-test-password",
            "name": "Test Owner",
        },
    )
    assert response.status_code == 201, response.text
    value = response.json()
    return {"Authorization": f"Bearer {value['access_token']}"}, value["user"]


def project(client, headers):
    org = client.post("/api/v1/organizations", json={"name": "Acme"}, headers=headers).json()
    response = client.post(
        "/api/v1/projects",
        json={
            "organization_id": org["id"],
            "name": "Website",
            "base_url": "http://fixture:8080",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return org, response.json()


def submit(client, headers, record, **extra):
    response = client.post(
        f"/api/v1/projects/{record['id']}/builds", json={"branch": "main", **extra}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


def claim(client):
    response = client.post("/api/v1/internal/jobs/claim", headers=WORKER)
    assert response.status_code == 200, response.text
    return response.json()


def png(color="red"):
    stream = io.BytesIO()
    Image.new("RGB", (10, 10), color).save(stream, format="PNG")
    return stream.getvalue()


def finish(client, job, status="NEW", changed=0):
    for kind in ["current"] if status == "NEW" else ["current", "diff"]:
        response = client.post(
            f"/api/v1/internal/jobs/{job['id']}/artifacts/{kind}",
            content=png(),
            headers={**WORKER, "X-Lease-Token": job["lease_token"], "Content-Type": "image/png"},
        )
        assert response.status_code == 201, response.text
    response = client.post(
        f"/api/v1/internal/jobs/{job['id']}/complete",
        headers=WORKER,
        json={
            "lease_token": job["lease_token"],
            "status": status,
            "changed_pixels": changed,
            "changed_percentage": changed,
            "duration_ms": 1000,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_authentication_and_password_validation(client):
    assert client.get("/api/v1/me").status_code == 401
    headers, user = account(client)
    assert client.get("/api/v1/me", headers=headers).json()["id"] == user["id"]
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": "owner@example.test", "password": "wrong"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "owner@example.test", "password": "a-long-test-password"},
        ).status_code
        == 200
    )
    invalid = client.post(
        "/api/v1/auth/register", json={"email": "invalid", "password": "secret", "name": "x"}
    )
    assert invalid.status_code == 422
    assert "secret" not in invalid.text
    expired = jwt.encode(
        {
            "sub": user["id"],
            "exp": now() - timedelta(seconds=1),
            "aud": "visora-api",
            "iss": "visora-local",
        },
        get_settings().secret_key,
        algorithm="HS256",
    )
    assert (
        client.get("/api/v1/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401
    )


def test_capture_approval_comparison_and_immutable_history(client):
    headers, _ = account(client)
    org, record = project(client, headers)
    build = submit(client, headers, record)
    job = claim(client)
    assert job["baseline_url"] is None
    assert claim(client) is None
    result = finish(client, job)
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/approve",
            headers=headers,
            json={"version": result["version"], "comment": "Initial baseline"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/approve",
            headers=headers,
            json={"version": result["version"]},
        ).status_code
        == 409
    )
    submit(client, headers, record)
    job2 = claim(client)
    assert job2["baseline_url"]
    assert client.get(job2["baseline_url"]).status_code == 200
    changed = finish(client, job2, "CHANGED", 10)
    assert (
        client.post(
            f"/api/v1/diffs/{changed['id']}/approve",
            headers=headers,
            json={"version": changed["version"]},
        ).status_code
        == 200
    )
    history = client.get(f"/api/v1/projects/{record['id']}/baselines", headers=headers).json()
    assert [baseline["revision"] for baseline in history] == [2, 1]
    assert history[0]["screenshot_id"] != history[1]["screenshot_id"]
    submit(client, headers, record)
    unchanged = finish(client, claim(client), "UNCHANGED")
    assert unchanged["status"] == "UNCHANGED"
    usage = client.get(f"/api/v1/organizations/{org['id']}/usage", headers=headers).json()
    assert usage["screenshots"] == 3
    assert (
        client.get(f"/api/v1/builds/{build['id']}", headers=headers).json()["status"] == "COMPLETED"
    )


def test_tenant_isolation_all_resources_and_signed_artifacts(client):
    owner, _ = account(client)
    org, record = project(client, owner)
    build = submit(client, owner, record)
    result = finish(client, claim(client))
    outsider, _ = account(client, "outsider@example.test")
    paths = [
        f"/organizations/{org['id']}",
        f"/organizations/{org['id']}/usage",
        f"/projects/{record['id']}",
        f"/projects/{record['id']}/builds",
        f"/projects/{record['id']}/baselines",
        f"/builds/{build['id']}",
        f"/builds/{build['id']}/results",
        f"/diffs/{result['id']}",
        f"/diffs/{result['id']}/artifacts",
    ]
    for path in paths:
        assert client.get("/api/v1" + path, headers=outsider).status_code == 404, path
    assert client.get("/api/v1/projects", headers=outsider).json() == []
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/approve",
            headers=outsider,
            json={"version": result["version"]},
        ).status_code
        == 404
    )
    urls = client.get(f"/api/v1/diffs/{result['id']}/artifacts", headers=owner).json()
    assert client.get(urls["current"]).status_code == 200
    assert client.get(urls["current"] + "tampered").status_code == 403
    assert client.get(urls["current"].split("?")[0]).status_code == 422


def test_viewer_and_developer_permissions(client):
    owner, _ = account(client)
    org, record = project(client, owner)
    viewer, user = account(client, "viewer@example.test")
    assert (
        client.post(
            f"/api/v1/organizations/{org['id']}/members",
            headers=owner,
            json={"user_id": user["id"], "role": "VIEWER"},
        ).status_code
        == 201
    )
    assert client.get(f"/api/v1/projects/{record['id']}", headers=viewer).status_code == 200
    assert (
        client.post(f"/api/v1/projects/{record['id']}/builds", headers=viewer, json={}).status_code
        == 403
    )
    developer, devuser = account(client, "developer@example.test")
    client.post(
        f"/api/v1/organizations/{org['id']}/members",
        headers=owner,
        json={"user_id": devuser["id"], "role": "DEVELOPER"},
    )
    submit(client, developer, record)
    result = finish(client, claim(client))
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/approve",
            headers=developer,
            json={"version": result["version"]},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/reject",
            headers=viewer,
            json={"version": result["version"]},
        ).status_code
        == 403
    )


def test_rejection_does_not_create_baseline(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    submit(client, headers, record)
    result = finish(client, claim(client))
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/reject",
            headers=headers,
            json={"version": result["version"], "comment": "Unintentional"},
        ).status_code
        == 200
    )
    assert client.get(f"/api/v1/projects/{record['id']}/baselines", headers=headers).json() == []
    reviews = client.get(f"/api/v1/diffs/{result['id']}/reviews", headers=headers).json()
    assert reviews[0]["comment"] == "Unintentional"


def test_build_and_completion_idempotency(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    first = submit(client, headers, record, idempotency_key="commit-1")
    second = submit(client, headers, record, idempotency_key="commit-1")
    assert first["id"] == second["id"]
    assert (
        client.post(
            f"/api/v1/projects/{record['id']}/builds",
            headers=headers,
            json={"branch": "other", "idempotency_key": "commit-1"},
        ).status_code
        == 409
    )
    job = claim(client)
    finish(client, job)
    response = client.post(
        f"/api/v1/internal/jobs/{job['id']}/complete",
        headers=WORKER,
        json={
            "lease_token": job["lease_token"],
            "status": "NEW",
            "changed_pixels": 0,
            "changed_percentage": 0,
            "duration_ms": 1000,
        },
    )
    assert response.status_code == 200
    with Session(client.database_engine) as session:
        assert session.scalar(select(func.count()).select_from(UsageEvent)) == 1


def test_worker_auth_png_validation_retries_and_expired_lease(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    build = submit(client, headers, record)
    assert client.post("/api/v1/internal/jobs/claim").status_code == 401
    job = claim(client)
    path = f"/api/v1/internal/jobs/{job['id']}/artifacts/current"
    assert (
        client.post(
            path,
            content=b"not png",
            headers={**WORKER, "X-Lease-Token": job["lease_token"], "Content-Type": "image/png"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            path,
            content=png(),
            headers={**WORKER, "X-Lease-Token": "wrong", "Content-Type": "image/png"},
        ).status_code
        == 409
    )
    for attempt in range(1, 4):
        assert job["attempt"] == attempt
        with Session(client.database_engine) as session:
            persisted = session.get(Job, job["id"])
            persisted.leased_until = now() - timedelta(seconds=1)
            session.commit()
        job = claim(client)
    assert job is None
    assert client.get(f"/api/v1/builds/{build['id']}", headers=headers).json()["status"] == "ERROR"


def test_stale_baseline_and_default_branch_pr_policy(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    submit(client, headers, record)
    first = finish(client, claim(client))
    submit(client, headers, record)
    stale = finish(client, claim(client))
    assert (
        client.post(
            f"/api/v1/diffs/{first['id']}/approve",
            headers=headers,
            json={"version": first["version"]},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/diffs/{stale['id']}/approve",
            headers=headers,
            json={"version": stale["version"]},
        ).status_code
        == 409
    )
    submit(client, headers, record, pull_request="12")
    changed = finish(client, claim(client), "CHANGED", 10)
    assert (
        client.post(
            f"/api/v1/diffs/{changed['id']}/approve",
            headers=headers,
            json={"version": changed["version"]},
        ).status_code
        == 403
    )
    submit(client, headers, record, branch="feature")
    job = claim(client)
    assert job["baseline_url"]
    feature = finish(client, job, "CHANGED", 10)
    assert (
        client.post(
            f"/api/v1/diffs/{feature['id']}/approve",
            headers=headers,
            json={"version": feature["version"]},
        ).status_code
        == 200
    )
    with Session(client.database_engine) as session:
        assert (
            session.scalar(
                select(func.count()).select_from(Baseline).where(Baseline.branch == "main")
            )
            == 1
        )


@pytest.mark.parametrize(
    "target",
    [
        "http://127.0.0.1",
        "http://169.254.169.254",
        "http://localhost",
        "ftp://example.com",
        "https://name:secret@example.com",
        "http://example.com:22",
    ],
)
def test_unsafe_target_validation(client, target):
    headers, _ = account(client)
    org = client.post("/api/v1/organizations", headers=headers, json={"name": "Org"}).json()
    assert (
        client.post(
            "/api/v1/projects",
            headers=headers,
            json={
                "organization_id": org["id"],
                "name": "Bad target",
                "base_url": target,
            },
        ).status_code
        == 422
    )


def test_production_fails_closed():
    with pytest.raises(ValueError):
        Settings(environment="production", auth_mode="local")


def test_project_patch_delete_and_artifact_revocation(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    submit(client, headers, record)
    result = finish(client, claim(client))
    url = client.get(f"/api/v1/diffs/{result['id']}/artifacts", headers=headers).json()["current"]
    patched = client.patch(
        f"/api/v1/projects/{record['id']}",
        headers=headers,
        json={"name": "Renamed", "viewport_width": 640},
    )
    assert patched.status_code == 200
    assert patched.json()["viewport_width"] == 640
    assert (
        client.patch(
            f"/api/v1/projects/{record['id']}",
            headers=headers,
            json={"base_url": "http://169.254.169.254"},
        ).status_code
        == 422
    )
    assert (
        client.get(f"/api/v1/projects/{record['id']}", headers=headers).json()["base_url"]
        == "http://fixture:8080"
    )
    assert client.delete(f"/api/v1/projects/{record['id']}", headers=headers).status_code == 204
    assert client.get(url).status_code == 404
    assert client.get("/api/v1/projects", headers=headers).json() == []
    assert client.get(f"/api/v1/builds/{result['build_id']}", headers=headers).status_code == 404


@pytest.mark.parametrize(
    "route", ["//169.254.169.254/", "http://example.com", "/\\localhost/", "/#secret"]
)
def test_route_cannot_escape_authorized_target(client, route):
    headers, _ = account(client)
    org = client.post("/api/v1/organizations", headers=headers, json={"name": "Org"}).json()
    response = client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "organization_id": org["id"],
            "name": "Escaped route",
            "base_url": "http://fixture:8080",
            "route": route,
        },
    )
    assert response.status_code == 422


def test_dimension_configuration_selects_separate_baseline_lineage(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    submit(client, headers, record)
    first = finish(client, claim(client))
    client.post(
        f"/api/v1/diffs/{first['id']}/approve", headers=headers, json={"version": first["version"]}
    )
    client.patch(f"/api/v1/projects/{record['id']}", headers=headers, json={"viewport_width": 640})
    submit(client, headers, record)
    assert claim(client)["baseline_url"] is None


def test_pending_build_cannot_be_reviewed_and_classification_is_validated(client):
    headers, _ = account(client)
    _, record = project(client, headers)
    build = submit(client, headers, record)
    result = client.get(f"/api/v1/builds/{build['id']}/results", headers=headers).json()[0]
    assert (
        client.post(
            f"/api/v1/diffs/{result['id']}/approve",
            headers=headers,
            json={"version": result["version"]},
        ).status_code
        == 409
    )
    job = claim(client)
    assert (
        client.post(
            f"/api/v1/internal/jobs/{job['id']}/complete",
            headers=WORKER,
            json={
                "lease_token": job["lease_token"],
                "status": "NEW",
                "changed_pixels": 0,
                "changed_percentage": 0,
                "duration_ms": 1000,
            },
        ).status_code
        == 409
    )
    first = finish(client, job)
    client.post(
        f"/api/v1/diffs/{first['id']}/approve", headers=headers, json={"version": first["version"]}
    )
    submit(client, headers, record)
    second_job = claim(client)
    for kind in ["current", "diff"]:
        client.post(
            f"/api/v1/internal/jobs/{second_job['id']}/artifacts/{kind}",
            content=png(),
            headers={
                **WORKER,
                "X-Lease-Token": second_job["lease_token"],
                "Content-Type": "image/png",
            },
        )
    assert (
        client.post(
            f"/api/v1/internal/jobs/{second_job['id']}/complete",
            headers=WORKER,
            json={
                "lease_token": second_job["lease_token"],
                "status": "UNCHANGED",
                "changed_pixels": 10,
                "changed_percentage": 10,
                "duration_ms": 1000,
            },
        ).status_code
        == 422
    )


def test_malformed_resource_ids_rejected_before_database(client):
    headers, _ = account(client)
    assert client.get("/api/v1/projects/not-a-uuid", headers=headers).status_code == 422
    assert (
        client.get("/api/v1/projects?organization_id=not-a-uuid", headers=headers).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/projects",
            headers=headers,
            json={
                "organization_id": "not-a-uuid",
                "name": "Invalid",
                "base_url": "https://example.com",
            },
        ).status_code
        == 422
    )
