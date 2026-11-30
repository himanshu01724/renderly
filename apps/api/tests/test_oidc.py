import json
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import Mock

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core import auth
from app.core.config import get_settings
from app.models import now
from tests.test_workflow import account, claim, finish, project, submit


def oidc_configuration(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "auth_mode", "oidc")
    monkeypatch.setattr(settings, "oidc_issuer", "https://identity.example.test/")
    monkeypatch.setattr(settings, "oidc_audience", "visora")
    return settings


@pytest.mark.parametrize(
    "failure",
    [
        jwt.PyJWKClientConnectionError("server connection details must stay private"),
        json.JSONDecodeError("private upstream response", "document", 0),
        UnicodeDecodeError("utf8", b"\xff", 0, 1, "private upstream response"),
    ],
)
def test_jwks_outage_is_safe_service_error(client, monkeypatch, failure):
    oidc_configuration(monkeypatch)
    keys = Mock()
    keys.get_signing_key_from_jwt.side_effect = failure
    monkeypatch.setattr(auth, "oidc_keys", lambda: keys)
    response = client.get("/api/v1/me", headers={"Authorization": "Bearer opaque-test-token"})
    assert response.status_code == 503
    assert "private" not in response.text
    assert response.json()["error"]["message"] == "Identity provider temporarily unavailable"


def test_oidc_verifies_audience_issuer_and_does_not_link_email(client, monkeypatch):
    _, local = account(client)
    settings = oidc_configuration(monkeypatch)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    keys = Mock()
    keys.get_signing_key_from_jwt.return_value = SimpleNamespace(key=key.public_key())
    monkeypatch.setattr(auth, "oidc_keys", lambda: keys)
    claims = {
        "sub": "provider-subject",
        "exp": now() + timedelta(minutes=5),
        "aud": settings.oidc_audience,
        "iss": settings.oidc_issuer,
        "email": local["email"],
        "name": "OIDC User",
    }

    def request(updated):
        encoded = jwt.encode(updated, key, algorithm="RS256", headers={"kid": "test-key"})
        return client.get("/api/v1/me", headers={"Authorization": f"Bearer {encoded}"})

    assert request(claims | {"aud": "another-service"}).status_code == 401
    assert request(claims | {"iss": "https://attacker.example.test"}).status_code == 401
    assert request(claims | {"sub": "s" * 600}).status_code == 401
    first = request(claims)
    assert first.status_code == 200
    assert first.json()["id"] != local["id"]
    assert request(claims).json()["id"] == first.json()["id"]
    assert (
        client.post(
            "/api/v1/auth/login",
            json={
                "email": local["email"],
                "password": "a-long-test-password",
            },
        ).status_code
        == 404
    )


def test_signed_local_token_malformed_subject_does_not_reach_database(client):
    encoded = jwt.encode(
        {
            "sub": "not-a-uuid",
            "exp": now() + timedelta(minutes=5),
            "aud": "visora-api",
            "iss": "visora-local",
        },
        get_settings().secret_key,
        algorithm="HS256",
    )
    response = client.get("/api/v1/me", headers={"Authorization": f"Bearer {encoded}"})
    assert response.status_code == 401


def test_disabling_auth_revokes_artifact_capabilities(client, monkeypatch):
    headers, _ = account(client)
    _, record = project(client, headers)
    submit(client, headers, record)
    result = finish(client, claim(client))
    url = client.get(f"/api/v1/diffs/{result['id']}/artifacts", headers=headers).json()["current"]
    assert client.get(url).status_code == 200
    monkeypatch.setattr(get_settings(), "auth_mode", "disabled")
    assert client.get(url).status_code == 403
