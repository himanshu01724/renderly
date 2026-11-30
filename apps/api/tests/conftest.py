import os

os.environ["VISORA_AUTH_MODE"] = "local"
os.environ["VISORA_SECRET_KEY"] = "test-api-signing-key-that-is-at-least-32-bytes"
os.environ["VISORA_WORKER_TOKEN"] = "test-worker-secret-that-is-at-least-32-bytes"
os.environ["VISORA_ALLOW_FIXTURE_TARGET"] = "true"
os.environ["VISORA_FIXTURE_HOST"] = "fixture"
os.environ["VISORA_FIXTURE_PORT"] = "8080"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.core.database import Base, get_db  # noqa: E402
from app.main import app, limits  # noqa: E402


@pytest.fixture
def client(tmp_path):
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    get_settings().artifact_dir = tmp_path / "artifacts"
    limits.clear()

    def database():
        with Session(engine, expire_on_commit=False) as session:
            try:
                yield session
                session.commit()
            except Exception:
                session.rollback()
                raise

    app.dependency_overrides[get_db] = database
    with TestClient(app) as test_client:
        test_client.database_engine = engine
        yield test_client
    app.dependency_overrides.clear()
    engine.dispose()
