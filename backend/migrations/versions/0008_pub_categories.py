"""new pub rating categories

Revision ID: 0008
Revises: 0007

Categories go from pint/vibe/value/staff/loos to aesthetic/beer/toilets/outside/staff.
`loos` becomes `toilets` and `staff` stays; the rest mean something else now, so they
are dropped, along with any rating that is left with nothing.
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        DELETE FROM pub_ratings WHERE NOT (scores ?| array['staff', 'loos']);
        UPDATE pub_ratings
           SET scores = (scores - 'pint' - 'vibe' - 'value' - 'loos')
                        || CASE WHEN scores ? 'loos'
                                THEN jsonb_build_object('toilets', scores -> 'loos')
                                ELSE '{}'::jsonb END;
        """
    )


def downgrade() -> None:
    # Only toilets/staff survive the round trip; the new categories can't map back.
    op.execute(
        """
        DELETE FROM pub_ratings WHERE NOT (scores ?| array['staff', 'toilets']);
        UPDATE pub_ratings
           SET scores = (scores - 'aesthetic' - 'beer' - 'outside' - 'toilets')
                        || CASE WHEN scores ? 'toilets'
                                THEN jsonb_build_object('loos', scores -> 'toilets')
                                ELSE '{}'::jsonb END;
        """
    )
