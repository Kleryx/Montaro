"""Base schema: extensions, text normalization, users, geography, imports, overrides, audit.

Revision ID: 0001_base
Revises:
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0001_base"
down_revision: str | None = None
branch_labels: Sequence[str] | None = ("base",)
depends_on: Sequence[str] | None = None

EXTENSIONS = ("postgis", "pg_trgm", "unaccent", "citext", "btree_gist")

TIMESTAMPS = """
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
"""

UPGRADE = f"""
CREATE FUNCTION montaro_normalize(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $fn$
    SELECT trim(regexp_replace(
        lower(public.unaccent('public.unaccent'::regdictionary,
            translate(input, 'șşțţăâîȘŞȚŢĂÂÎ', 'ssttaaiSSTTAAI'))),
        '[^a-z0-9]+', ' ', 'g'))
$fn$;

CREATE FUNCTION montaro_set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END
$fn$;

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email citext NOT NULL UNIQUE,
    email_verified_at timestamptz,
    password_hash text,
    display_name text NOT NULL,
    locale text NOT NULL DEFAULT 'ro',
    {TIMESTAMPS},
    deleted_at timestamptz,
    deletion_scheduled_at timestamptz,
    banned_until timestamptz,
    CONSTRAINT ck_users_display_name CHECK (char_length(display_name) BETWEEN 2 AND 50),
    CONSTRAINT ck_users_locale CHECK (locale IN ('ro', 'en'))
);

CREATE TABLE user_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role text NOT NULL,
    scope_type text,
    scope_id uuid,
    granted_by uuid,
    granted_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_roles UNIQUE NULLS NOT DISTINCT (user_id, role, scope_type, scope_id),
    CONSTRAINT ck_user_roles_role CHECK (
        role IN ('moderator', 'editor', 'admin', 'park_admin', 'hut_keeper', 'guide')),
    CONSTRAINT ck_user_roles_scope_type CHECK (scope_type IN ('area', 'poi'))
);
CREATE INDEX ix_user_roles_user_id ON user_roles (user_id);

CREATE TABLE areas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL,
    name text NOT NULL,
    name_normalized text GENERATED ALWAYS AS (montaro_normalize(name)) STORED,
    osm_type char(1),
    osm_id bigint,
    protect_class text,
    website text,
    geom geometry(MultiPolygon, 4326) NOT NULL,
    source text NOT NULL DEFAULT 'osm',
    status text NOT NULL DEFAULT 'active',
    {TIMESTAMPS},
    CONSTRAINT uq_areas_osm UNIQUE (osm_type, osm_id),
    CONSTRAINT ck_areas_kind CHECK (kind IN ('county', 'protected_area', 'massif')),
    CONSTRAINT ck_areas_source CHECK (source IN ('osm', 'editor')),
    CONSTRAINT ck_areas_status CHECK (status IN ('active', 'retired'))
);
CREATE INDEX ix_areas_geom ON areas USING gist (geom);
CREATE INDEX ix_areas_name_trgm ON areas USING gin (name_normalized gin_trgm_ops);

CREATE TABLE import_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL,
    status text NOT NULL DEFAULT 'running',
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    source_url text,
    source_date date,
    source_checksum text,
    stats jsonb NOT NULL DEFAULT '{{}}',
    error text,
    CONSTRAINT ck_import_runs_kind CHECK (kind IN ('osm', 'dem', 'tiles', 'transit', 'routing')),
    CONSTRAINT ck_import_runs_status CHECK (
        status IN ('running', 'succeeded', 'failed', 'aborted'))
);

CREATE TABLE trails (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    osm_type char(1) NOT NULL DEFAULT 'r',
    osm_id bigint NOT NULL,
    parent_id uuid REFERENCES trails (id) ON DELETE CASCADE,
    stage_number integer,
    name text,
    name_normalized text GENERATED ALWAYS AS (montaro_normalize(name)) STORED,
    ref text,
    network text,
    activity text NOT NULL DEFAULT 'hiking',
    marking jsonb,
    from_name text,
    to_name text,
    description text,
    website text,
    operator text,
    geom geometry(MultiLineString, 4326) NOT NULL,
    start_point geometry(Point, 4326),
    end_point geometry(Point, 4326),
    length_m integer NOT NULL,
    ascent_m integer,
    descent_m integer,
    min_ele_m integer,
    max_ele_m integer,
    duration_s integer,
    duration_reverse_s integer,
    effort smallint,
    sac_scale_max text,
    is_loop boolean,
    osm_direction_reversed boolean NOT NULL DEFAULT false,
    direction_confidence text NOT NULL DEFAULT 'unknown',
    gap_count integer NOT NULL DEFAULT 0,
    gap_length_m integer NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'active',
    retired_at timestamptz,
    osm_version integer,
    osm_timestamp timestamptz,
    geometry_hash text,
    tags jsonb NOT NULL DEFAULT '{{}}',
    last_import_run_id uuid REFERENCES import_runs (id),
    {TIMESTAMPS},
    CONSTRAINT uq_trails_osm UNIQUE (osm_type, osm_id),
    CONSTRAINT ck_trails_activity CHECK (activity IN (
        'hiking', 'mtb', 'bicycle', 'running', 'ski_touring', 'snowshoe', 'via_ferrata')),
    CONSTRAINT ck_trails_length CHECK (length_m >= 0),
    CONSTRAINT ck_trails_effort CHECK (effort BETWEEN 1 AND 4),
    CONSTRAINT ck_trails_sac_scale CHECK (sac_scale_max IN ('T1', 'T2', 'T3', 'T4', 'T5', 'T6')),
    CONSTRAINT ck_trails_direction CHECK (direction_confidence IN ('high', 'low', 'unknown')),
    CONSTRAINT ck_trails_status CHECK (status IN ('active', 'retired', 'hidden'))
);
CREATE INDEX ix_trails_geom ON trails USING gist (geom);
CREATE INDEX ix_trails_start_point ON trails USING gist (start_point);
CREATE INDEX ix_trails_name_trgm ON trails USING gin (name_normalized gin_trgm_ops);
CREATE INDEX ix_trails_status ON trails (status);
CREATE INDEX ix_trails_parent_id ON trails (parent_id);
CREATE INDEX ix_trails_activity ON trails (activity);

CREATE TABLE trail_profiles (
    trail_id uuid PRIMARY KEY REFERENCES trails (id) ON DELETE CASCADE,
    sample_interval_m smallint NOT NULL DEFAULT 20,
    distances_m integer[],
    elevations_m real[],
    parts integer[],
    dem_source text,
    computed_at timestamptz
);

CREATE TABLE trail_ways (
    way_id bigint PRIMARY KEY,
    geom geometry(LineString, 4326) NOT NULL,
    highway text,
    sac_scale text,
    trail_visibility text,
    surface text,
    smoothness text,
    tags jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_trail_ways_geom ON trail_ways USING gist (geom);

CREATE TABLE trail_way_members (
    trail_id uuid NOT NULL REFERENCES trails (id) ON DELETE CASCADE,
    way_id bigint NOT NULL REFERENCES trail_ways (way_id) ON DELETE CASCADE,
    sequence integer NOT NULL,
    role text NOT NULL DEFAULT '',
    reversed boolean NOT NULL DEFAULT false,
    PRIMARY KEY (trail_id, sequence)
);
CREATE INDEX ix_trail_way_members_way_id ON trail_way_members (way_id);

CREATE TABLE pois (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    osm_type char(1),
    osm_id bigint,
    category text NOT NULL,
    name text,
    name_normalized text GENERATED ALWAYS AS (montaro_normalize(name)) STORED,
    ele_m integer,
    tags jsonb NOT NULL DEFAULT '{{}}',
    geom geometry(Point, 4326) NOT NULL,
    status text NOT NULL DEFAULT 'active',
    retired_at timestamptz,
    {TIMESTAMPS},
    CONSTRAINT uq_pois_osm UNIQUE (osm_type, osm_id),
    CONSTRAINT ck_pois_category CHECK (category IN (
        'peak', 'saddle', 'alpine_hut', 'wilderness_hut', 'shelter', 'camp_site', 'spring',
        'drinking_water', 'viewpoint', 'waterfall', 'cave_entrance', 'lake', 'parking',
        'train_station', 'bus_stop', 'mountain_rescue', 'picnic_site', 'information',
        'guidepost', 'place', 'climbing_crag')),
    CONSTRAINT ck_pois_status CHECK (status IN ('active', 'retired'))
);
CREATE INDEX ix_pois_geom ON pois USING gist (geom);
CREATE INDEX ix_pois_name_trgm ON pois USING gin (name_normalized gin_trgm_ops);
CREATE INDEX ix_pois_category ON pois (category);

CREATE TABLE trail_pois (
    trail_id uuid NOT NULL REFERENCES trails (id) ON DELETE CASCADE,
    poi_id uuid NOT NULL REFERENCES pois (id) ON DELETE CASCADE,
    distance_along_m integer NOT NULL,
    distance_from_trail_m integer NOT NULL,
    PRIMARY KEY (trail_id, poi_id)
);

CREATE TABLE trail_areas (
    trail_id uuid NOT NULL REFERENCES trails (id) ON DELETE CASCADE,
    area_id uuid NOT NULL REFERENCES areas (id) ON DELETE CASCADE,
    PRIMARY KEY (trail_id, area_id)
);

CREATE TABLE import_issues (
    id bigserial PRIMARY KEY,
    run_id uuid NOT NULL REFERENCES import_runs (id) ON DELETE CASCADE,
    severity text NOT NULL,
    code text NOT NULL,
    osm_type char(1),
    osm_id bigint,
    trail_id uuid,
    details jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_import_issues_severity CHECK (severity IN ('info', 'warning', 'error'))
);
CREATE INDEX ix_import_issues_run_id ON import_issues (run_id);

CREATE TABLE trail_overrides (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trail_id uuid NOT NULL REFERENCES trails (id) ON DELETE CASCADE,
    field text NOT NULL,
    value jsonb NOT NULL,
    reason text NOT NULL,
    source_url text,
    status text NOT NULL DEFAULT 'active',
    created_by uuid REFERENCES users (id) ON DELETE SET NULL,
    geometry_hash_at_creation text,
    {TIMESTAMPS},
    CONSTRAINT uq_trail_overrides_field UNIQUE (trail_id, field),
    CONSTRAINT ck_trail_overrides_field CHECK (field IN (
        'name', 'description', 'from_name', 'to_name', 'direction_reversed', 'hidden',
        'sac_scale_max', 'website')),
    CONSTRAINT ck_trail_overrides_status CHECK (status IN ('active', 'needs_review'))
);

CREATE TABLE audit_log (
    id bigserial PRIMARY KEY,
    actor_id uuid REFERENCES users (id) ON DELETE SET NULL,
    action text NOT NULL,
    target_type text,
    target_id text,
    before jsonb,
    after jsonb,
    ip_prefix text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_audit_log_created_at ON audit_log (created_at);

CREATE FUNCTION montaro_audit_log_guard() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.actor_id IS NULL
           AND (NEW.id, NEW.action, NEW.target_type, NEW.target_id, NEW.before::text,
                NEW.after::text, NEW.ip_prefix, NEW.created_at)
               IS NOT DISTINCT FROM
               (OLD.id, OLD.action, OLD.target_type, OLD.target_id, OLD.before::text,
                OLD.after::text, OLD.ip_prefix, OLD.created_at)
        THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'audit_log rows cannot be modified'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF OLD.created_at > now() - interval '730 days' THEN
        RAISE EXCEPTION 'audit_log rows newer than 730 days cannot be deleted'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
END
$fn$;

CREATE TRIGGER trg_audit_log_guard BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION montaro_audit_log_guard();
"""  # noqa: S608 - only module constants are interpolated

UPDATED_AT_TABLES = ("users", "areas", "trails", "trail_ways", "pois", "trail_overrides")

TABLES_DROP_ORDER = (
    "audit_log",
    "trail_overrides",
    "import_issues",
    "trail_areas",
    "trail_pois",
    "pois",
    "trail_way_members",
    "trail_ways",
    "trail_profiles",
    "trails",
    "import_runs",
    "areas",
    "user_roles",
    "users",
)


def split_statements(sql: str) -> list[str]:
    """Split on `;` at line ends, keeping $fn$-quoted function bodies whole (asyncpg runs one
    statement per call)."""
    statements: list[str] = []
    current: list[str] = []
    in_body = False
    for line in sql.splitlines():
        current.append(line)
        if line.count("$fn$") % 2 == 1:
            in_body = not in_body
        if not in_body and line.rstrip().endswith(";"):
            statement = "\n".join(current).strip()
            if statement:
                statements.append(statement)
            current = []
    rest = "\n".join(current).strip()
    if rest:
        statements.append(rest)
    return statements


def upgrade() -> None:
    for extension in EXTENSIONS:
        op.execute(f"CREATE EXTENSION IF NOT EXISTS {extension}")
    for statement in split_statements(UPGRADE):
        op.execute(statement)
    for table in UPDATED_AT_TABLES:
        op.execute(
            f"CREATE TRIGGER trg_{table}_updated_at BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION montaro_set_updated_at()"
        )


def downgrade() -> None:
    for table in TABLES_DROP_ORDER:
        op.execute(f"DROP TABLE IF EXISTS {table} CASCADE")
    op.execute("DROP FUNCTION IF EXISTS montaro_audit_log_guard()")
    op.execute("DROP FUNCTION IF EXISTS montaro_set_updated_at()")
    op.execute("DROP FUNCTION IF EXISTS montaro_normalize(text)")
    for extension in reversed(EXTENSIONS):
        op.execute(f"DROP EXTENSION IF EXISTS {extension}")
