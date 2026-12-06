"""Editorial overrides of imported trails and the append-only audit log."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from montaro_api.core.models.base import Base, TimestampMixin

OVERRIDE_FIELDS = (
    "name", "description", "from_name", "to_name", "direction_reversed", "hidden",
    "sac_scale_max", "website",
)  # fmt: skip


class TrailOverride(TimestampMixin, Base):
    __tablename__ = "trail_overrides"
    __table_args__ = (
        UniqueConstraint("trail_id", "field", name="uq_trail_overrides_field"),
        CheckConstraint(
            "field IN (" + ", ".join(f"'{f}'" for f in OVERRIDE_FIELDS) + ")",
            name="ck_trail_overrides_field",
        ),
        CheckConstraint("status IN ('active', 'needs_review')", name="ck_trail_overrides_status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid, primary_key=True, server_default=text("gen_random_uuid()")
    )
    trail_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("trails.id", ondelete="CASCADE"), nullable=False
    )
    field: Mapped[str] = mapped_column(Text, nullable=False)
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="active")
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    geometry_hash_at_creation: Mapped[str | None] = mapped_column(Text)


class AuditLog(Base):
    """Append-only: a trigger blocks updates (except clearing actor_id) and recent deletes."""

    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_log_created_at", "created_at"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
    )
    action: Mapped[str] = mapped_column(Text, nullable=False)
    target_type: Mapped[str | None] = mapped_column(Text)
    target_id: Mapped[str | None] = mapped_column(Text)
    before: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    ip_prefix: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
