from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Build, Member, Organization, Project, User, VisualDiff

WRITE_ROLES = {"OWNER", "ADMIN", "DEVELOPER"}
ADMIN_ROLES = {"OWNER", "ADMIN"}


def membership(
    db: Session, user: User, organization_id: str, roles: set[str] | None = None
) -> Member:
    member = db.scalar(
        select(Member).where(Member.organization_id == organization_id, Member.user_id == user.id)
    )
    if member is None:
        raise HTTPException(404, "Resource not found")
    if roles and member.role not in roles:
        raise HTTPException(403, "Insufficient organization role")
    return member


def organization(db: Session, user: User, resource_id: str) -> tuple[Organization, Member]:
    member = membership(db, user, resource_id)
    record = db.get(Organization, resource_id)
    if record is None:
        raise HTTPException(404, "Resource not found")
    return record, member


def project(db: Session, user: User, resource_id: str, roles: set[str] | None = None) -> Project:
    record = db.get(Project, resource_id)
    if record is None or record.deleted_at:
        raise HTTPException(404, "Resource not found")
    membership(db, user, record.organization_id, roles)
    return record


def build(db: Session, user: User, resource_id: str) -> Build:
    record = db.get(Build, resource_id)
    if record is None:
        raise HTTPException(404, "Resource not found")
    project(db, user, record.project_id)
    return record


def diff(db: Session, user: User, resource_id: str, roles: set[str] | None = None) -> VisualDiff:
    record = db.get(VisualDiff, resource_id)
    if record is None:
        raise HTTPException(404, "Resource not found")
    project(db, user, record.project_id, roles)
    return record
