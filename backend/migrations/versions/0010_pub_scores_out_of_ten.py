"""pub scores out of ten

Revision ID: 0010
Revises: 0009

Scores go from 1..5 to 1..10 in half steps, so existing ones are doubled.
"""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE pub_ratings
           SET scores = (SELECT jsonb_object_agg(key, value::numeric * 2)
                           FROM jsonb_each_text(scores));
        """
    )


def downgrade() -> None:
    # Rounds up to a whole star, so half points are lost.
    op.execute(
        """
        UPDATE pub_ratings
           SET scores = (SELECT jsonb_object_agg(key, ceil(value::numeric / 2))
                           FROM jsonb_each_text(scores));
        """
    )
