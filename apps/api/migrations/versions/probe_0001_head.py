"""CI probe."""

revision: str = "probe_0001"
down_revision: str | None = "0001_base"
branch_labels = ("probe",)
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
