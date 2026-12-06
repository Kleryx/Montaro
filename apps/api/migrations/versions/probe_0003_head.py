"""CI probe: second head in the same branch."""

revision: str = "probe_0003"
down_revision: str | None = "probe_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
