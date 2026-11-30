import hashlib
import hmac
import json
import secrets
from datetime import timedelta
from functools import lru_cache
from typing import Annotated, Any
from uuid import UUID

import jwt
from fastapi import Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.models import User, now

Db = Annotated[Session, Depends(get_db)]
security = HTTPBearer(auto_error=False)


def password_hash(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000)
    return f"{salt}${digest.hex()}"


def password_valid(password: str, encoded: str) -> bool:
    salt, digest = encoded.split("$", 1)
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000).hex()
    return hmac.compare_digest(candidate, digest)


def create_token(user: User) -> str:
    return jwt.encode(
        {
            "sub": user.id,
            "exp": now() + timedelta(hours=1),
            "aud": "visora-api",
            "iss": "visora-local",
        },
        get_settings().secret_key,
        algorithm="HS256",
    )


@lru_cache
def oidc_keys() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(get_settings().oidc_jwks_url, timeout=5)


def current_user(
    db: Db,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(security)],
) -> User:
    settings = get_settings()
    if not credentials or settings.auth_mode == "disabled":
        raise HTTPException(401, "Authentication required")
    try:
        claims: dict[str, Any]
        if settings.auth_mode == "local":
            claims = jwt.decode(
                credentials.credentials,
                settings.secret_key,
                algorithms=["HS256"],
                audience="visora-api",
                issuer="visora-local",
                options={"require": ["sub", "exp", "iss", "aud"]},
            )
            try:
                user_id = str(UUID(claims["sub"]))
            except (ValueError, TypeError, AttributeError) as exc:
                raise HTTPException(401, "Invalid authentication subject") from exc
            user = db.get(User, user_id)
        else:
            try:
                key = oidc_keys().get_signing_key_from_jwt(credentials.credentials)
            except (
                jwt.PyJWKClientConnectionError,
                json.JSONDecodeError,
                UnicodeDecodeError,
                OSError,
            ) as exc:
                raise HTTPException(503, "Identity provider temporarily unavailable") from exc
            claims = jwt.decode(
                credentials.credentials,
                key.key,
                algorithms=["RS256"],
                audience=settings.oidc_audience,
                issuer=settings.oidc_issuer,
                options={"require": ["sub", "exp", "iss", "aud"]},
            )
            # Never link an OIDC account to a local account merely by matching email.
            if not isinstance(claims["sub"], str) or not claims["sub"]:
                raise HTTPException(401, "Invalid authentication subject")
            subject = f"{settings.oidc_issuer}|{claims['sub']}"
            if len(subject) > 500:
                raise HTTPException(401, "Invalid authentication subject")
            user = db.scalar(select(User).where(User.oidc_subject == subject))
            if user is None:
                user = User(
                    oidc_subject=subject,
                    email=f"{hashlib.sha256(subject.encode()).hexdigest()}@oidc.invalid",
                    name=str(claims.get("name", "OIDC user"))[:100],
                )
                db.add(user)
                db.flush()
        if user is None:
            raise HTTPException(401, "Invalid authentication")
        return user
    except jwt.PyJWTError as exc:
        raise HTTPException(401, "Invalid or expired authentication") from exc


CurrentUser = Annotated[User, Depends(current_user)]


def worker_auth(x_worker_token: Annotated[str | None, Header()] = None) -> None:
    configured = get_settings().worker_token
    if not configured or not x_worker_token or not hmac.compare_digest(configured, x_worker_token):
        raise HTTPException(401, "Worker authentication required")
