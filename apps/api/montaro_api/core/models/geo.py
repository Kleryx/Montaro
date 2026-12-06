"""Geography: areas, trails and their profiles, OSM ways, points of interest and their links."""

import uuid
from datetime import datetime
from typing import Any

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    CHAR,
    REAL,
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from montaro_api.core.models.base import Base, TimestampMixin

ACTIVITIES = ("hiking", "mtb", "bicycle", "running", "ski_touring", "snowshoe", "via_ferrata")
POI_CATEGORIES = (
    "peak", "saddle", "alpine_hut", "wilderness_hut", "shelter", "camp_site", "spring",
    "drinking_water", "viewpoint", "waterfall", "cave_entrance", "lake", "parking",
    "train_station", "bus_stop", "mountain_rescue", "picnic_site", "information", "guidepost",
    "place", "climbing_crag",
)  # fmt: skip


def geometry(kind: str) -> Geometry:
    # Spatial indexes are declared explicitly in __table_args__, as in the migration.
    return Geometry(kind, srid=4326, spatial_index=False)


def normalized(column: str) -> Computed:
    return Computed(f"montaro_normalize({column})", persisted=True)


def uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(Uuid, primary_key=True, server_default=text("gen_random_uuid()"))


class Area(TimestampMixin, Base):
    __tablename__ = "areas"
    __table_args__ = (
        UniqueConstraint("osm_type", "osm_id", name="uq_areas_osm"),
        CheckConstraint("kind IN ('county', 'protected_area', 'massif')", name="ck_areas_kind"),
        CheckConstraint("source IN ('osm', 'editor')", name="ck_areas_source"),
        CheckConstraint("status IN ('active', 'retired')", name="ck_areas_status"),
        Index("ix_areas_geom", "geom", postgresql_using="gist"),
        Index(
            "ix_areas_name_trgm",
            "name_normalized",
            postgresql_using="gin",
            postgresql_ops={"name_normalized": "gin_trgm_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    name_normalized: Mapped[str | None] = mapped_column(Text, normalized("name"))
    osm_type: Mapped[str | None] = mapped_column(CHAR(1))
    osm_id: Mapped[int | None] = mapped_column(BigInteger)
    protect_class: Mapped[str | None] = mapped_column(Text)
    website: Mapped[str | None] = mapped_column(Text)
    geom: Mapped[WKBElement] = mapped_column(geometry("MULTIPOLYGON"), nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False, server_default="osm")
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="active")


class Trail(TimestampMixin, Base):
    __tablename__ = "trails"
    __table_args__ = (
        UniqueConstraint("osm_type", "osm_id", name="uq_trails_osm"),
        CheckConstraint(
            "activity IN ('hiking', 'mtb', 'bicycle', 'running', 'ski_touring', 'snowshoe',"
            " 'via_ferrata')",
            name="ck_trails_activity",
        ),
        CheckConstraint("length_m >= 0", name="ck_trails_length"),
        CheckConstraint("effort BETWEEN 1 AND 4", name="ck_trails_effort"),
        CheckConstraint(
            "sac_scale_max IN ('T1', 'T2', 'T3', 'T4', 'T5', 'T6')", name="ck_trails_sac_scale"
        ),
        CheckConstraint(
            "direction_confidence IN ('high', 'low', 'unknown')", name="ck_trails_direction"
        ),
        CheckConstraint("status IN ('active', 'retired', 'hidden')", name="ck_trails_status"),
        Index("ix_trails_geom", "geom", postgresql_using="gist"),
        Index("ix_trails_start_point", "start_point", postgresql_using="gist"),
        Index(
            "ix_trails_name_trgm",
            "name_normalized",
            postgresql_using="gin",
            postgresql_ops={"name_normalized": "gin_trgm_ops"},
        ),
        Index("ix_trails_status", "status"),
        Index("ix_trails_parent_id", "parent_id"),
        Index("ix_trails_activity", "activity"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    slug: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    osm_type: Mapped[str] = mapped_column(CHAR(1), nullable=False, server_default="r")
    osm_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("trails.id", ondelete="CASCADE")
    )
    stage_number: Mapped[int | None] = mapped_column(Integer)
    name: Mapped[str | None] = mapped_column(Text)
    name_normalized: Mapped[str | None] = mapped_column(Text, normalized("name"))
    ref: Mapped[str | None] = mapped_column(Text)
    network: Mapped[str | None] = mapped_column(Text)
    activity: Mapped[str] = mapped_column(Text, nullable=False, server_default="hiking")
    marking: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    from_name: Mapped[str | None] = mapped_column(Text)
    to_name: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    website: Mapped[str | None] = mapped_column(Text)
    operator: Mapped[str | None] = mapped_column(Text)
    geom: Mapped[WKBElement] = mapped_column(geometry("MULTILINESTRING"), nullable=False)
    start_point: Mapped[WKBElement | None] = mapped_column(geometry("POINT"))
    end_point: Mapped[WKBElement | None] = mapped_column(geometry("POINT"))
    length_m: Mapped[int] = mapped_column(Integer, nullable=False)
    ascent_m: Mapped[int | None] = mapped_column(Integer)
    descent_m: Mapped[int | None] = mapped_column(Integer)
    min_ele_m: Mapped[int | None] = mapped_column(Integer)
    max_ele_m: Mapped[int | None] = mapped_column(Integer)
    duration_s: Mapped[int | None] = mapped_column(Integer)
    duration_reverse_s: Mapped[int | None] = mapped_column(Integer)
    effort: Mapped[int | None] = mapped_column(SmallInteger)
    sac_scale_max: Mapped[str | None] = mapped_column(Text)
    is_loop: Mapped[bool | None] = mapped_column(Boolean)
    osm_direction_reversed: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    direction_confidence: Mapped[str] = mapped_column(
        Text, nullable=False, server_default="unknown"
    )
    gap_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    gap_length_m: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="active")
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    osm_version: Mapped[int | None] = mapped_column(Integer)
    osm_timestamp: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    geometry_hash: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    last_import_run_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("import_runs.id"))


class TrailProfile(Base):
    __tablename__ = "trail_profiles"

    trail_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("trails.id", ondelete="CASCADE"), primary_key=True
    )
    sample_interval_m: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default="20"
    )
    distances_m: Mapped[list[int] | None] = mapped_column(ARRAY(Integer))
    # Elements may be null where the elevation model has no value.
    elevations_m: Mapped[list[float | None] | None] = mapped_column(ARRAY(REAL))
    parts: Mapped[list[int] | None] = mapped_column(ARRAY(Integer))
    dem_source: Mapped[str | None] = mapped_column(Text)
    computed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TrailWay(Base):
    __tablename__ = "trail_ways"
    __table_args__ = (Index("ix_trail_ways_geom", "geom", postgresql_using="gist"),)

    way_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    geom: Mapped[WKBElement] = mapped_column(geometry("LINESTRING"), nullable=False)
    highway: Mapped[str | None] = mapped_column(Text)
    sac_scale: Mapped[str | None] = mapped_column(Text)
    trail_visibility: Mapped[str | None] = mapped_column(Text)
    surface: Mapped[str | None] = mapped_column(Text)
    smoothness: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )


class TrailWayMember(Base):
    __tablename__ = "trail_way_members"
    __table_args__ = (Index("ix_trail_way_members_way_id", "way_id"),)

    trail_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("trails.id", ondelete="CASCADE"), primary_key=True
    )
    sequence: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    way_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("trail_ways.way_id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(Text, nullable=False, server_default="")
    reversed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))


class Poi(TimestampMixin, Base):
    __tablename__ = "pois"
    __table_args__ = (
        UniqueConstraint("osm_type", "osm_id", name="uq_pois_osm"),
        CheckConstraint(
            "category IN (" + ", ".join(f"'{c}'" for c in POI_CATEGORIES) + ")",
            name="ck_pois_category",
        ),
        CheckConstraint("status IN ('active', 'retired')", name="ck_pois_status"),
        Index("ix_pois_geom", "geom", postgresql_using="gist"),
        Index(
            "ix_pois_name_trgm",
            "name_normalized",
            postgresql_using="gin",
            postgresql_ops={"name_normalized": "gin_trgm_ops"},
        ),
        Index("ix_pois_category", "category"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    osm_type: Mapped[str | None] = mapped_column(CHAR(1))
    osm_id: Mapped[int | None] = mapped_column(BigInteger)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    name: Mapped[str | None] = mapped_column(Text)
    name_normalized: Mapped[str | None] = mapped_column(Text, normalized("name"))
    ele_m: Mapped[int | None] = mapped_column(Integer)
    tags: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    geom: Mapped[WKBElement] = mapped_column(geometry("POINT"), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="active")
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TrailPoi(Base):
    __tablename__ = "trail_pois"

    trail_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("trails.id", ondelete="CASCADE"), primary_key=True
    )
    poi_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("pois.id", ondelete="CASCADE"), primary_key=True
    )
    distance_along_m: Mapped[int] = mapped_column(Integer, nullable=False)
    distance_from_trail_m: Mapped[int] = mapped_column(Integer, nullable=False)


class TrailArea(Base):
    __tablename__ = "trail_areas"

    trail_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("trails.id", ondelete="CASCADE"), primary_key=True
    )
    area_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("areas.id", ondelete="CASCADE"), primary_key=True
    )
