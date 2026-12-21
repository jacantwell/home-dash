"""pub rankings

Revision ID: 0007
Revises: 0006

One row per pub on the map, one rating per person per pub.
`scores` is {"<category>": 1..5}; categories live in api/pubs.py.
`osm_ref` ("node/123") is set when the pub came from OpenStreetMap.
"""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE pubs (
          id            uuid             PRIMARY KEY DEFAULT gen_random_uuid(),
          name          text             NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
          address       text             CHECK (char_length(address) <= 200),
          lat           double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
          lng           double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
          osm_ref       text             UNIQUE
                                         CHECK (osm_ref ~ '^(node|way|relation)/[0-9]+$'),
          clerk_user_id text             NOT NULL,
          added_by_name text             NOT NULL DEFAULT '',
          created_at    timestamptz      NOT NULL DEFAULT now()
        );
        CREATE INDEX pubs_created_at_idx ON pubs (created_at DESC);

        CREATE TABLE pub_ratings (
          pub_id        uuid        NOT NULL REFERENCES pubs (id) ON DELETE CASCADE,
          clerk_user_id text        NOT NULL,
          rater_name    text        NOT NULL DEFAULT '',
          scores        jsonb       NOT NULL
                                    CHECK (jsonb_typeof(scores) = 'object' AND scores <> '{}'),
          note          text        CHECK (char_length(note) <= 280),
          updated_at    timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (pub_id, clerk_user_id)
        );
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE pub_ratings; DROP TABLE pubs;")
