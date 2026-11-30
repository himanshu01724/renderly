from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import JSON, Float, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, UTCDateTime


def now() -> datetime:
    return datetime.now(UTC)


def identifier() -> str:
    return str(uuid4())


class Record:
    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=identifier)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=now)


class User(Record, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(320), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str | None] = mapped_column(Text)
    oidc_subject: Mapped[str | None] = mapped_column(String(500), unique=True)


class Organization(Record, Base):
    __tablename__ = "organizations"
    name: Mapped[str] = mapped_column(String(100))


class Member(Record, Base):
    __tablename__ = "organization_members"
    __table_args__ = (UniqueConstraint("organization_id", "user_id"),)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    role: Mapped[str] = mapped_column(String(20))


class Project(Record, Base):
    __tablename__ = "projects"
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    base_url: Mapped[str] = mapped_column(String(2048))
    route: Mapped[str] = mapped_column(String(1024), default="/")
    viewport_width: Mapped[int] = mapped_column(default=1280)
    viewport_height: Mapped[int] = mapped_column(default=800)
    threshold: Mapped[float] = mapped_column(Float, default=0.1)
    ready_selector: Mapped[str] = mapped_column(String(500), default="body")
    mask_selectors: Mapped[list[str]] = mapped_column(JSON, default=list)
    default_branch: Mapped[str] = mapped_column(String(200), default="main")
    deleted_at: Mapped[datetime | None] = mapped_column(UTCDateTime())


class TestCase(Record, Base):
    __tablename__ = "test_cases"
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    name: Mapped[str] = mapped_column(default="Default route")


class Build(Record, Base):
    __tablename__ = "builds"
    __table_args__ = (UniqueConstraint("project_id", "idempotency_key"),)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    branch: Mapped[str] = mapped_column(String(200))
    commit_sha: Mapped[str | None] = mapped_column(String(64))
    pull_request: Mapped[str | None] = mapped_column(String(100))
    idempotency_key: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20), default="QUEUED")
    changed_count: Mapped[int] = mapped_column(default=0)
    error_count: Mapped[int] = mapped_column(default=0)
    total_count: Mapped[int] = mapped_column(default=1)


class Screenshot(Record, Base):
    __tablename__ = "screenshots"
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    object_key: Mapped[str] = mapped_column(String(500), unique=True)
    size_bytes: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)


class Baseline(Record, Base):
    __tablename__ = "baselines"
    __table_args__ = (UniqueConstraint("project_id", "lineage_key", "branch", "revision"),)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    test_case_id: Mapped[str] = mapped_column(ForeignKey("test_cases.id"))
    lineage_key: Mapped[str] = mapped_column(String(64))
    branch: Mapped[str] = mapped_column(String(200))
    browser: Mapped[str] = mapped_column(default="chromium")
    viewport_width: Mapped[int] = mapped_column(Integer)
    viewport_height: Mapped[int] = mapped_column(Integer)
    environment: Mapped[str] = mapped_column(default="default")
    revision: Mapped[int] = mapped_column(Integer)
    screenshot_id: Mapped[str] = mapped_column(ForeignKey("screenshots.id"))
    approved_by: Mapped[str] = mapped_column(ForeignKey("users.id"))


class VisualDiff(Record, Base):
    __tablename__ = "visual_diffs"
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    build_id: Mapped[str] = mapped_column(ForeignKey("builds.id"), index=True, unique=True)
    baseline_id: Mapped[str | None] = mapped_column(ForeignKey("baselines.id"))
    current_id: Mapped[str | None] = mapped_column(ForeignKey("screenshots.id"))
    diff_id: Mapped[str | None] = mapped_column(ForeignKey("screenshots.id"))
    status: Mapped[str] = mapped_column(String(20), default="NEW")
    review_status: Mapped[str] = mapped_column(String(20), default="PENDING")
    changed_pixels: Mapped[int] = mapped_column(default=0)
    changed_percentage: Mapped[float] = mapped_column(Float, default=0)
    error: Mapped[str | None] = mapped_column(String(500))
    version: Mapped[int] = mapped_column(default=1)
    __mapper_args__ = {"version_id_col": version}


class Job(Record, Base):
    __tablename__ = "test_runs"
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), index=True)
    build_id: Mapped[str] = mapped_column(ForeignKey("builds.id"), unique=True)
    diff_id: Mapped[str] = mapped_column(ForeignKey("visual_diffs.id"), unique=True)
    test_case_id: Mapped[str] = mapped_column(ForeignKey("test_cases.id"))
    lineage_key: Mapped[str] = mapped_column(String(64))
    configuration: Mapped[dict[str, Any]] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="QUEUED", index=True)
    attempt: Mapped[int] = mapped_column(default=0)
    lease_token: Mapped[str | None] = mapped_column(String(100))
    leased_until: Mapped[datetime | None] = mapped_column(UTCDateTime())


class Review(Record, Base):
    __tablename__ = "reviews"
    diff_id: Mapped[str] = mapped_column(ForeignKey("visual_diffs.id"), unique=True)
    reviewer_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(20))
    comment: Mapped[str | None] = mapped_column(Text)


class UsageEvent(Record, Base):
    __tablename__ = "usage_events"
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    job_id: Mapped[str] = mapped_column(ForeignKey("test_runs.id"), unique=True)
    screenshots: Mapped[int] = mapped_column(default=1)
    duration_ms: Mapped[int] = mapped_column(default=0)
    storage_bytes: Mapped[int] = mapped_column(default=0)


class AuditLog(Record, Base):
    __tablename__ = "audit_logs"
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(100))
    resource_id: Mapped[str] = mapped_column(Uuid(as_uuid=False))
