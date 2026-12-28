"""pub icon

Revision ID: 0009
Revises: 0008

The map icon someone picked for a pub. NULL means the frontend chooses.
Allowed names live in api/pubs.py.
"""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE pubs ADD COLUMN icon text CHECK (char_length(icon) BETWEEN 1 AND 20);")


def downgrade() -> None:
    op.execute("ALTER TABLE pubs DROP COLUMN icon;")
