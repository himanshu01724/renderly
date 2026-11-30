import secrets
from datetime import timedelta
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy import func, select, update

from app.core.auth import (
    CurrentUser,
    Db,
    create_token,
    password_hash,
    password_valid,
    worker_auth,
)
from app.core.config import get_settings
from app.models import (
    AuditLog,
    Baseline,
    Build,
    Job,
    Member,
    Organization,
    Project,
    Review,
    Screenshot,
    TestCase,
    UsageEvent,
    User,
    VisualDiff,
    now,
)
from app.repositories import access
from app.schemas import (
    ArtifactOut,
    ArtifactsOut,
    BaselineOut,
    BuildCreate,
    BuildOut,
    CompleteJob,
    DiffOut,
    FailJob,
    JobOut,
    Login,
    MemberCreate,
    OrganizationCreate,
    OrganizationOut,
    ProjectCreate,
    ProjectOut,
    ProjectPatch,
    Register,
    ReviewCreate,
    ReviewOut,
    Token,
    UsageOut,
    UserOut,
    UUIDStr,
)
from app.services.artifacts import artifact_path, artifact_url, store_png
from app.services.targets import target_configuration

router = APIRouter(prefix="/api/v1")
internal = APIRouter(prefix="/internal", dependencies=[Depends(worker_auth)])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


def org_out(record: Organization, member: Member) -> OrganizationOut:
    return OrganizationOut(
        id=record.id, name=record.name, created_at=record.created_at, role=member.role
    )


def audit(db: Db, user: User, organization_id: str, action: str, resource_id: UUIDStr) -> None:
    db.add(
        AuditLog(
            organization_id=organization_id,
            actor_id=user.id,
            action=action,
            resource_id=resource_id,
        )
    )


def local_auth() -> None:
    if get_settings().auth_mode != "local":
        raise HTTPException(404, "Local authentication is disabled")


@router.post("/auth/register", response_model=Token, status_code=201)
def register(data: Register, db: Db, _: Annotated[None, Depends(local_auth)]) -> Token:
    if db.scalar(select(User).where(User.email == data.email)):
        raise HTTPException(409, "Account already exists")
    user = User(email=data.email, name=data.name, password_hash=password_hash(data.password))
    db.add(user)
    db.flush()
    return Token(access_token=create_token(user), user=UserOut.model_validate(user))


@router.post("/auth/login", response_model=Token)
def login(data: Login, db: Db, _: Annotated[None, Depends(local_auth)]) -> Token:
    user = db.scalar(select(User).where(User.email == data.email.strip().lower()))
    # Perform a password hash for unknown accounts to avoid a cheap account oracle.
    stored = user.password_hash if user and user.password_hash else password_hash("invalid-account")
    if not password_valid(data.password, stored) or user is None or not user.password_hash:
        raise HTTPException(401, "Invalid email or password")
    return Token(access_token=create_token(user), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


@router.post("/organizations", response_model=OrganizationOut, status_code=201)
def create_organization(data: OrganizationCreate, db: Db, user: CurrentUser) -> OrganizationOut:
    record = Organization(name=data.name)
    db.add(record)
    db.flush()
    member = Member(organization_id=record.id, user_id=user.id, role="OWNER")
    db.add(member)
    audit(db, user, record.id, "organization.created", record.id)
    db.flush()
    return org_out(record, member)


@router.get("/organizations", response_model=list[OrganizationOut])
def organizations(
    db: Db, user: CurrentUser, limit: Limit = 50, offset: Offset = 0
) -> list[OrganizationOut]:
    rows = db.execute(
        select(Organization, Member)
        .join(Member, Member.organization_id == Organization.id)
        .where(Member.user_id == user.id)
        .order_by(Organization.created_at)
        .limit(limit)
        .offset(offset)
    )
    return [org_out(record, member) for record, member in rows]


@router.get("/organizations/{resource_id}", response_model=OrganizationOut)
def get_organization(resource_id: UUIDStr, db: Db, user: CurrentUser) -> OrganizationOut:
    return org_out(*access.organization(db, user, resource_id))


@router.post("/organizations/{resource_id}/members", status_code=201)
def add_member(
    resource_id: UUIDStr, data: MemberCreate, db: Db, user: CurrentUser
) -> dict[str, str]:
    access.membership(db, user, resource_id, access.ADMIN_ROLES)
    if db.get(User, data.user_id) is None:
        raise HTTPException(404, "User not found")
    member = Member(organization_id=resource_id, user_id=data.user_id, role=data.role)
    db.add(member)
    audit(db, user, resource_id, "member.added", data.user_id)
    db.flush()
    return {"id": member.id, "user_id": member.user_id, "role": member.role}


@router.get("/organizations/{resource_id}/usage", response_model=UsageOut)
def usage(resource_id: UUIDStr, db: Db, user: CurrentUser) -> UsageOut:
    access.membership(db, user, resource_id)
    screenshots, duration = db.execute(
        select(
            func.coalesce(func.sum(UsageEvent.screenshots), 0),
            func.coalesce(func.sum(UsageEvent.duration_ms), 0),
        ).where(UsageEvent.organization_id == resource_id)
    ).one()
    storage = db.scalar(
        select(func.coalesce(func.sum(Screenshot.size_bytes), 0)).where(
            Screenshot.organization_id == resource_id
        )
    )
    return UsageOut(
        screenshots=screenshots, browser_minutes=duration / 60000, storage_bytes=storage or 0
    )


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create_project(data: ProjectCreate, db: Db, user: CurrentUser) -> Project:
    access.membership(db, user, data.organization_id, access.WRITE_ROLES)
    target_configuration(data)
    record = Project(**data.model_dump())
    db.add(record)
    db.flush()
    db.add(TestCase(project_id=record.id))
    audit(db, user, record.organization_id, "project.created", record.id)
    return record


@router.get("/projects", response_model=list[ProjectOut])
def projects(
    db: Db,
    user: CurrentUser,
    organization_id: UUIDStr | None = None,
    limit: Limit = 50,
    offset: Offset = 0,
) -> list[Project]:
    query = (
        select(Project)
        .join(Member, Member.organization_id == Project.organization_id)
        .where(Member.user_id == user.id, Project.deleted_at.is_(None))
    )
    if organization_id:
        access.membership(db, user, organization_id)
        query = query.where(Project.organization_id == organization_id)
    return list(db.scalars(query.order_by(Project.created_at.desc()).limit(limit).offset(offset)))


@router.get("/projects/{resource_id}", response_model=ProjectOut)
def get_project(resource_id: UUIDStr, db: Db, user: CurrentUser) -> Project:
    return access.project(db, user, resource_id)


@router.patch("/projects/{resource_id}", response_model=ProjectOut)
def patch_project(resource_id: UUIDStr, data: ProjectPatch, db: Db, user: CurrentUser) -> Project:
    record = access.project(db, user, resource_id, access.WRITE_ROLES)
    updates = data.model_dump(exclude_unset=True)
    if any(value is None for value in updates.values()):
        raise HTTPException(422, "Project values cannot be null")
    combined = ProjectOut.model_validate(record).model_dump(exclude={"id", "created_at"}) | updates
    checked = ProjectCreate.model_validate(combined)
    target_configuration(checked)
    for key, value in updates.items():
        setattr(record, key, value)
    audit(db, user, record.organization_id, "project.updated", record.id)
    db.flush()
    return record


@router.delete("/projects/{resource_id}", status_code=204)
def delete_project(resource_id: UUIDStr, db: Db, user: CurrentUser) -> Response:
    record = access.project(db, user, resource_id, access.ADMIN_ROLES)
    record.deleted_at = now()
    audit(db, user, record.organization_id, "project.deleted", record.id)
    return Response(status_code=204)


def selected_baseline(db: Db, project: Project, branch: str, lineage: str) -> Baseline | None:
    for candidate in dict.fromkeys([branch, project.default_branch]):
        record = db.scalar(
            select(Baseline)
            .where(
                Baseline.project_id == project.id,
                Baseline.branch == candidate,
                Baseline.lineage_key == lineage,
            )
            .order_by(Baseline.revision.desc())
            .limit(1)
        )
        if record:
            return record
    return None


@router.post("/projects/{resource_id}/builds", response_model=BuildOut, status_code=201)
def create_build(resource_id: UUIDStr, data: BuildCreate, db: Db, user: CurrentUser) -> Build:
    project = access.project(db, user, resource_id, access.WRITE_ROLES)
    if data.idempotency_key:
        existing = db.scalar(
            select(Build).where(
                Build.project_id == resource_id, Build.idempotency_key == data.idempotency_key
            )
        )
        if existing:
            if (existing.branch, existing.commit_sha, existing.pull_request) != (
                data.branch,
                data.commit_sha,
                data.pull_request,
            ):
                raise HTTPException(409, "Idempotency key was used for another request")
            return existing
    active = db.scalar(
        select(func.count())
        .select_from(Job)
        .where(
            Job.organization_id == project.organization_id, Job.status.in_(["QUEUED", "RUNNING"])
        )
    )
    if active and active >= 10:
        raise HTTPException(429, "Organization concurrent build limit reached")
    configuration = ProjectCreate.model_validate(
        ProjectOut.model_validate(project).model_dump(exclude={"id", "created_at"})
    )
    url, lineage = target_configuration(configuration)
    baseline = selected_baseline(db, project, data.branch, lineage)
    record = Build(
        organization_id=project.organization_id, project_id=project.id, **data.model_dump()
    )
    db.add(record)
    db.flush()
    result = VisualDiff(
        organization_id=project.organization_id,
        project_id=project.id,
        build_id=record.id,
        baseline_id=baseline.id if baseline else None,
    )
    db.add(result)
    db.flush()
    case = db.scalar(select(TestCase).where(TestCase.project_id == project.id))
    assert case is not None
    db.add(
        Job(
            organization_id=project.organization_id,
            project_id=project.id,
            build_id=record.id,
            diff_id=result.id,
            test_case_id=case.id,
            lineage_key=lineage,
            configuration={**configuration.model_dump(), "url": url},
        )
    )
    audit(db, user, project.organization_id, "build.created", record.id)
    return record


@router.get("/projects/{resource_id}/builds", response_model=list[BuildOut])
def builds(
    resource_id: UUIDStr, db: Db, user: CurrentUser, limit: Limit = 50, offset: Offset = 0
) -> list[Build]:
    access.project(db, user, resource_id)
    return list(
        db.scalars(
            select(Build)
            .where(Build.project_id == resource_id)
            .order_by(Build.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    )


@router.get("/builds/{resource_id}", response_model=BuildOut)
def get_build(resource_id: UUIDStr, db: Db, user: CurrentUser) -> Build:
    return access.build(db, user, resource_id)


@router.get("/builds/{resource_id}/results", response_model=list[DiffOut])
def results(resource_id: UUIDStr, db: Db, user: CurrentUser) -> list[VisualDiff]:
    access.build(db, user, resource_id)
    return list(db.scalars(select(VisualDiff).where(VisualDiff.build_id == resource_id)))


@router.get("/diffs/{resource_id}", response_model=DiffOut)
def get_diff(resource_id: UUIDStr, db: Db, user: CurrentUser) -> VisualDiff:
    return access.diff(db, user, resource_id)


@router.get("/diffs/{resource_id}/artifacts", response_model=ArtifactsOut)
def artifacts(resource_id: UUIDStr, db: Db, user: CurrentUser) -> ArtifactsOut:
    record = access.diff(db, user, resource_id)
    baseline = db.get(Baseline, record.baseline_id) if record.baseline_id else None
    return ArtifactsOut(
        baseline=artifact_url(baseline.screenshot_id if baseline else None),
        current=artifact_url(record.current_id),
        diff=artifact_url(record.diff_id),
    )


@router.get("/diffs/{resource_id}/reviews", response_model=list[ReviewOut])
def reviews(resource_id: UUIDStr, db: Db, user: CurrentUser) -> list[Review]:
    access.diff(db, user, resource_id)
    return list(db.scalars(select(Review).where(Review.diff_id == resource_id)))


def review_diff(
    resource_id: UUIDStr, data: ReviewCreate, db: Db, user: User, approve: bool
) -> VisualDiff:
    record = access.diff(db, user, resource_id, access.WRITE_ROLES)
    # Serialize revisions for a project's lineages in addition to optimistic diff locking.
    project = db.scalar(select(Project).where(Project.id == record.project_id).with_for_update())
    assert project is not None
    build = db.get(Build, record.build_id)
    assert build is not None
    if record.version != data.version or record.review_status != "PENDING":
        raise HTTPException(409, "Review changed; refresh before reviewing")
    if build.status != "COMPLETED" or record.status not in {"NEW", "CHANGED"}:
        raise HTTPException(409, "Only completed new or changed screenshots can be reviewed")
    if approve:
        if build.branch == project.default_branch:
            access.membership(db, user, project.organization_id, access.ADMIN_ROLES)
            if build.pull_request:
                raise HTTPException(
                    403, "Pull requests cannot replace protected default-branch baselines"
                )
        job = db.scalar(select(Job).where(Job.diff_id == record.id))
        assert job is not None and record.current_id is not None
        current = selected_baseline(db, project, build.branch, job.lineage_key)
        if (current.id if current else None) != record.baseline_id:
            raise HTTPException(409, "Baseline advanced; execute a fresh build before approving")
        revision = (
            db.scalar(
                select(func.max(Baseline.revision)).where(
                    Baseline.project_id == project.id,
                    Baseline.branch == build.branch,
                    Baseline.lineage_key == job.lineage_key,
                )
            )
            or 0
        )
        db.add(
            Baseline(
                organization_id=project.organization_id,
                project_id=project.id,
                test_case_id=job.test_case_id,
                lineage_key=job.lineage_key,
                branch=build.branch,
                viewport_width=job.configuration["viewport_width"],
                viewport_height=job.configuration["viewport_height"],
                revision=revision + 1,
                screenshot_id=record.current_id,
                approved_by=user.id,
            )
        )
    record.review_status = "APPROVED" if approve else "REJECTED"
    db.add(
        Review(
            diff_id=record.id,
            reviewer_id=user.id,
            status=record.review_status,
            comment=data.comment,
        )
    )
    audit(db, user, record.organization_id, f"diff.{record.review_status.lower()}", record.id)
    db.flush()
    return record


@router.post("/diffs/{resource_id}/approve", response_model=DiffOut)
def approve(resource_id: UUIDStr, data: ReviewCreate, db: Db, user: CurrentUser) -> VisualDiff:
    return review_diff(resource_id, data, db, user, True)


@router.post("/diffs/{resource_id}/reject", response_model=DiffOut)
def reject(resource_id: UUIDStr, data: ReviewCreate, db: Db, user: CurrentUser) -> VisualDiff:
    return review_diff(resource_id, data, db, user, False)


@router.get("/projects/{resource_id}/baselines", response_model=list[BaselineOut])
def baselines(
    resource_id: UUIDStr, db: Db, user: CurrentUser, limit: Limit = 50, offset: Offset = 0
) -> list[Baseline]:
    access.project(db, user, resource_id)
    return list(
        db.scalars(
            select(Baseline)
            .where(Baseline.project_id == resource_id)
            .order_by(Baseline.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    )


@router.get("/baselines/{resource_id}/history", response_model=list[BaselineOut])
def baseline_history(
    resource_id: UUIDStr, db: Db, user: CurrentUser, limit: Limit = 50, offset: Offset = 0
) -> list[Baseline]:
    record = db.get(Baseline, resource_id)
    if record is None:
        raise HTTPException(404, "Resource not found")
    access.project(db, user, record.project_id)
    return list(
        db.scalars(
            select(Baseline)
            .where(
                Baseline.project_id == record.project_id,
                Baseline.lineage_key == record.lineage_key,
                Baseline.branch == record.branch,
            )
            .order_by(Baseline.revision.desc())
            .limit(limit)
            .offset(offset)
        )
    )


@router.get("/artifacts/{resource_id}")
def download_artifact(resource_id: UUIDStr, token: str, db: Db) -> FileResponse:
    if get_settings().auth_mode == "disabled" or len(get_settings().secret_key) < 32:
        raise HTTPException(403, "Artifact access is disabled")
    try:
        claims = jwt.decode(
            token,
            get_settings().secret_key,
            algorithms=["HS256"],
            audience="visora-artifact",
            options={"require": ["sub", "exp", "aud"]},
        )
        if claims["sub"] != resource_id:
            raise jwt.InvalidTokenError
    except jwt.PyJWTError as exc:
        raise HTTPException(403, "Invalid or expired artifact access") from exc
    record = db.get(Screenshot, resource_id)
    if record is None or not artifact_path(record).is_file():
        raise HTTPException(404, "Artifact not found")
    project = db.get(Project, record.project_id)
    if project is None or project.deleted_at:
        raise HTTPException(404, "Artifact not found")
    return FileResponse(
        artifact_path(record),
        media_type="image/png",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )


def assert_lease(db: Db, job_id: UUIDStr, token: str) -> Job:
    job = db.scalar(select(Job).where(Job.id == job_id).with_for_update())
    if job is None:
        raise HTTPException(404, "Job not found")
    if not job.lease_token or not secrets.compare_digest(job.lease_token, token):
        raise HTTPException(409, "Invalid job lease")
    if job.status != "RUNNING" or not job.leased_until or job.leased_until <= now():
        raise HTTPException(409, "Job lease is no longer active")
    return job


def terminal_failure(db: Db, job: Job) -> None:
    job.status = "DEAD"
    build = db.get(Build, job.build_id)
    result = db.get(VisualDiff, job.diff_id)
    assert build is not None and result is not None
    build.status, build.error_count = "ERROR", 1
    result.status, result.error = "ERROR", "Capture failed after bounded retries"


@internal.post("/jobs/claim", response_model=JobOut | None)
def claim_job(db: Db) -> JobOut | None:
    settings = get_settings()
    expired = list(
        db.scalars(
            select(Job)
            .where(Job.status == "RUNNING", Job.leased_until < now())
            .with_for_update(skip_locked=True)
        )
    )
    for expired_job in expired:
        if expired_job.attempt >= settings.max_job_attempts:
            terminal_failure(db, expired_job)
        else:
            expired_job.status = "QUEUED"
    db.flush()
    job = db.scalar(
        select(Job)
        .where(Job.status == "QUEUED")
        .order_by(Job.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if job is None:
        return None
    token = secrets.token_urlsafe(32)
    # Conditional update also prevents duplicate claims under the SQLite test adapter.
    claimed = db.execute(
        update(Job)
        .where(Job.id == job.id, Job.status == "QUEUED")
        .values(
            status="RUNNING",
            lease_token=token,
            attempt=Job.attempt + 1,
            leased_until=now() + timedelta(seconds=settings.job_lease_seconds),
        )
        .returning(Job.id)
    ).scalar_one_or_none()
    if claimed is None:
        return None
    db.refresh(job)
    build = db.get(Build, job.build_id)
    result = db.get(VisualDiff, job.diff_id)
    assert build is not None and result is not None
    build.status = "RUNNING"
    # Discard previous attempt refs; immutable objects are left for retention cleanup.
    result.current_id, result.diff_id = None, None
    baseline = db.get(Baseline, result.baseline_id) if result.baseline_id else None
    config = job.configuration
    return JobOut(
        id=job.id,
        lease_token=token,
        attempt=job.attempt,
        build_id=job.build_id,
        diff_id=job.diff_id,
        url=config["url"],
        viewport_width=config["viewport_width"],
        viewport_height=config["viewport_height"],
        threshold=config["threshold"],
        ready_selector=config["ready_selector"],
        mask_selectors=config["mask_selectors"],
        baseline_url=artifact_url(baseline.screenshot_id if baseline else None),
    )


@internal.post("/jobs/{job_id}/artifacts/{kind}", response_model=ArtifactOut, status_code=201)
async def upload_artifact(
    job_id: UUIDStr,
    kind: str,
    request: Request,
    db: Db,
    x_lease_token: Annotated[str, Header()],
) -> Screenshot:
    if kind not in {"current", "diff"}:
        raise HTTPException(422, "Unknown artifact kind")
    if request.headers.get("content-type", "").split(";")[0] != "image/png":
        raise HTTPException(415, "Expected image/png")
    job = assert_lease(db, job_id, x_lease_token)
    result = db.get(VisualDiff, job.diff_id)
    assert result is not None
    field = "current_id" if kind == "current" else "diff_id"
    if getattr(result, field):
        raise HTTPException(409, "Artifact already uploaded for this attempt")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > get_settings().max_artifact_bytes:
            raise HTTPException(413, "PNG exceeds artifact size limit")
    record = store_png(db, bytes(data), job.organization_id, job.project_id)
    setattr(result, field, record.id)
    return record


@internal.post("/jobs/{job_id}/complete", response_model=DiffOut)
def complete_job(job_id: UUIDStr, data: CompleteJob, db: Db) -> VisualDiff:
    previous = db.get(Job, job_id)
    if previous and previous.status == "COMPLETED" and previous.lease_token == data.lease_token:
        result = db.get(VisualDiff, previous.diff_id)
        assert result is not None
        return result
    job = assert_lease(db, job_id, data.lease_token)
    result = db.get(VisualDiff, job.diff_id)
    build = db.get(Build, job.build_id)
    assert result is not None and build is not None
    if data.status != "ERROR":
        if result.current_id is None:
            raise HTTPException(409, "Current artifact required")
        if data.status == "NEW" and result.baseline_id is not None:
            raise HTTPException(409, "Existing baseline must be compared")
        if data.status != "NEW" and (not result.baseline_id or not result.diff_id):
            raise HTTPException(409, "Baseline and difference artifacts required")
        expected = (
            "CHANGED" if data.changed_percentage > job.configuration["threshold"] else "UNCHANGED"
        )
        if data.status != "NEW" and data.status != expected:
            raise HTTPException(422, "Classification does not match configured threshold")
    result.status = data.status
    result.changed_pixels = data.changed_pixels
    result.changed_percentage = data.changed_percentage
    # Raw worker exceptions can contain URLs or secrets; persist only a fixed safe message.
    result.error = "Screenshot comparison failed" if data.status == "ERROR" else None
    build.status = "ERROR" if data.status == "ERROR" else "COMPLETED"
    build.error_count = int(data.status == "ERROR")
    build.changed_count = int(data.status in {"NEW", "CHANGED"})
    job.status = "COMPLETED"
    artifacts = [
        db.get(Screenshot, identifier)
        for identifier in (result.current_id, result.diff_id)
        if identifier
    ]
    db.add(
        UsageEvent(
            organization_id=job.organization_id,
            job_id=job.id,
            screenshots=int(result.current_id is not None),
            duration_ms=data.duration_ms,
            storage_bytes=sum(artifact.size_bytes for artifact in artifacts if artifact),
        )
    )
    db.flush()
    return result


@internal.post("/jobs/{job_id}/fail")
def fail_job(job_id: UUIDStr, data: FailJob, db: Db) -> dict[str, str]:
    job = assert_lease(db, job_id, data.lease_token)
    if job.attempt >= get_settings().max_job_attempts:
        terminal_failure(db, job)
    else:
        job.status = "QUEUED"
    return {"status": job.status}


router.include_router(internal)
