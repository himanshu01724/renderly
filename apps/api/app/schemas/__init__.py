from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

UUIDStr = Annotated[
    str,
    StringConstraints(
        pattern=r"^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$"
    ),
]


class Contract(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")


class UserOut(Contract):
    id: str
    email: str
    name: str


class Register(Contract):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=256)
    name: str = Field(min_length=1, max_length=100)

    @field_validator("email")
    @classmethod
    def email_address(cls, value: str) -> str:
        value = value.strip().lower()
        if "@" not in value or any(c.isspace() for c in value):
            raise ValueError("Invalid email address")
        return value


class Login(Contract):
    email: str = Field(max_length=320)
    password: str = Field(max_length=256)


class Token(Contract):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class OrganizationCreate(Contract):
    name: str = Field(min_length=1, max_length=100)


class OrganizationOut(OrganizationCreate):
    id: str
    created_at: datetime
    role: str


class MemberCreate(Contract):
    user_id: UUIDStr
    role: Literal["ADMIN", "DEVELOPER", "VIEWER"]


class ProjectCreate(Contract):
    organization_id: UUIDStr
    name: str = Field(min_length=1, max_length=100)
    base_url: str = Field(max_length=2048)
    route: str = Field(default="/", max_length=1024)
    viewport_width: int = Field(default=1280, ge=320, le=1920)
    viewport_height: int = Field(default=800, ge=320, le=1080)
    threshold: float = Field(default=0.1, ge=0, le=100)
    ready_selector: str = Field(default="body", min_length=1, max_length=500)
    mask_selectors: list[str] = Field(default_factory=list, max_length=20)
    default_branch: str = Field(default="main", min_length=1, max_length=200)

    @field_validator("mask_selectors")
    @classmethod
    def selectors(cls, values: list[str]) -> list[str]:
        if any(not value or len(value) > 500 for value in values):
            raise ValueError("Mask selectors must be 1-500 characters")
        return values


class ProjectOut(ProjectCreate):
    id: str
    created_at: datetime


class ProjectPatch(Contract):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    base_url: str | None = Field(default=None, max_length=2048)
    route: str | None = Field(default=None, max_length=1024)
    viewport_width: int | None = Field(default=None, ge=320, le=1920)
    viewport_height: int | None = Field(default=None, ge=320, le=1080)
    threshold: float | None = Field(default=None, ge=0, le=100)
    ready_selector: str | None = Field(default=None, min_length=1, max_length=500)
    mask_selectors: list[str] | None = Field(default=None, max_length=20)


class BuildCreate(Contract):
    branch: str = Field(default="main", min_length=1, max_length=200)
    commit_sha: str | None = Field(default=None, max_length=64, pattern=r"^[a-fA-F0-9]+$")
    pull_request: str | None = Field(default=None, max_length=100)
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=100)


class BuildOut(Contract):
    id: str
    project_id: str
    branch: str
    commit_sha: str | None
    pull_request: str | None
    status: str
    created_at: datetime
    changed_count: int
    error_count: int
    total_count: int


class DiffOut(Contract):
    id: str
    project_id: str
    build_id: str
    baseline_id: str | None
    status: str
    review_status: str
    changed_pixels: int
    changed_percentage: float
    error: str | None
    version: int
    created_at: datetime


class ArtifactsOut(Contract):
    baseline: str | None
    current: str | None
    diff: str | None


class ReviewCreate(Contract):
    version: int = Field(ge=1)
    comment: str | None = Field(default=None, max_length=2000)


class ReviewOut(Contract):
    id: str
    reviewer_id: str
    status: str
    comment: str | None
    created_at: datetime


class BaselineOut(Contract):
    id: str
    project_id: str
    test_case_id: str
    branch: str
    browser: str
    environment: str
    viewport_width: int
    viewport_height: int
    revision: int
    screenshot_id: str
    approved_by: str
    created_at: datetime


class UsageOut(Contract):
    screenshots: int
    browser_minutes: float
    storage_bytes: int


class JobOut(Contract):
    id: str
    lease_token: str
    attempt: int
    build_id: str
    diff_id: str
    url: str
    viewport_width: int
    viewport_height: int
    threshold: float
    ready_selector: str
    mask_selectors: list[str]
    baseline_url: str | None
    navigation_timeout_ms: int = 30000
    readiness_timeout_ms: int = 15000


class CompleteJob(Contract):
    lease_token: str
    status: Literal["NEW", "UNCHANGED", "CHANGED", "ERROR"]
    changed_pixels: int = Field(ge=0)
    changed_percentage: float = Field(ge=0, le=100)
    error: str | None = Field(default=None, max_length=500)
    duration_ms: int = Field(ge=0, le=300000)


class FailJob(Contract):
    lease_token: str
    error: str = Field(max_length=500)


class ArtifactOut(Contract):
    id: str
    size_bytes: int
    width: int
    height: int
