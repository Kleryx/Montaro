"""SQLAlchemy models for the base schema (migration 0001_base)."""

from montaro_api.core.models.admin import AuditLog, TrailOverride
from montaro_api.core.models.base import Base, TimestampMixin, include_object
from montaro_api.core.models.geo import (
    Area,
    Poi,
    Trail,
    TrailArea,
    TrailPoi,
    TrailProfile,
    TrailWay,
    TrailWayMember,
)
from montaro_api.core.models.imports import ImportIssue, ImportRun
from montaro_api.core.models.users import User, UserRole

__all__ = [
    "Area",
    "AuditLog",
    "Base",
    "ImportIssue",
    "ImportRun",
    "Poi",
    "TimestampMixin",
    "Trail",
    "TrailArea",
    "TrailOverride",
    "TrailPoi",
    "TrailProfile",
    "TrailWay",
    "TrailWayMember",
    "User",
    "UserRole",
    "include_object",
]
