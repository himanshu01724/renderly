from functools import lru_cache
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="VISORA_", env_file=".env", extra="ignore")
    environment: str = "development"
    auth_mode: str = "disabled"
    database_url: str = "sqlite:///./visora.db"
    secret_key: str = ""
    worker_token: str = ""
    artifact_dir: Path = Path(".artifacts")
    allowed_origins: list[str] = ["http://localhost:5173"]
    oidc_issuer: str = ""
    oidc_audience: str = ""
    oidc_jwks_url: str = ""
    artifact_ttl_seconds: int = 300
    job_lease_seconds: int = 300
    max_job_attempts: int = 3
    max_artifact_bytes: int = 20 * 1024 * 1024
    allow_fixture_target: bool = False
    fixture_host: str = "fixture"
    fixture_port: int = 8080

    @model_validator(mode="after")
    def safe_configuration(self) -> "Settings":
        if self.auth_mode not in {"disabled", "local", "oidc"}:
            raise ValueError("Unknown authentication mode")
        if self.auth_mode != "disabled":
            if len(self.secret_key) < 32 or len(self.worker_token) < 32:
                raise ValueError("Configure independent secrets of at least 32 characters")
            if self.secret_key == self.worker_token:
                raise ValueError("API and worker secrets must be distinct")
        if self.environment != "development":
            if self.auth_mode != "oidc":
                raise ValueError("Local authentication is restricted to development")
            if self.allow_fixture_target:
                raise ValueError("Fixture targets are restricted to development")
            # Local filesystem and database queue are deliberately not production adapters.
            raise ValueError("Production deployment requires S3/SQS and isolated egress adapters")
        if self.auth_mode == "oidc" and not all(
            value.startswith("https://") for value in (self.oidc_issuer, self.oidc_jwks_url)
        ):
            raise ValueError("OIDC requires configured HTTPS issuer and JWKS URL")
        if self.auth_mode == "oidc" and not self.oidc_audience:
            raise ValueError("OIDC audience is required")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
