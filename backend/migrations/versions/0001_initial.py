"""Initial schema: projects, preferences, sessions.

Revision ID: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The app also creates missing tables at start-up, so skip any that exist.
    existing = set(sa.inspect(op.get_bind()).get_table_names())
    if "projects" not in existing:
        op.create_table(
            "projects",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String(120), nullable=False),
            sa.Column("document", sa.JSON, nullable=False),
            sa.Column("thumbnail", sa.Text, nullable=False),
            sa.Column("object_count", sa.Integer, nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
    if "preferences" not in existing:
        op.create_table(
            "preferences",
            sa.Column("key", sa.String(60), primary_key=True),
            sa.Column("value", sa.JSON, nullable=False),
        )
    if "sessions" not in existing:
        op.create_table(
            "sessions",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("mode", sa.String(30), nullable=False),
            sa.Column("duration_s", sa.Integer, nullable=False),
            sa.Column("frames", sa.Integer, nullable=False),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    for table in ("sessions", "preferences", "projects"):
        op.drop_table(table)
