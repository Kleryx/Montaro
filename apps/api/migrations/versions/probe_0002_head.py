"""CI probe."""

revision: str = "probe_0002"
down_revision: str | None = "probe_0001"
branch_labels = ("probe",) if "2" == "1" else None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
