"""account names

Revision ID: 0011
Revises: 0010

Names the admin gives accounts. They win over the name stored with each row,
so a rename shows up on old ratings too.
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE account_names (
          clerk_user_id text        PRIMARY KEY,
          name          text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
          updated_at    timestamptz NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE account_names;")
