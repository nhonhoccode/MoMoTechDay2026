"""An Tâm verification sessions, invitations and audit timeline.

Keep this schema frozen: later ORM columns are applied by later revisions.
"""

from alembic import op
import sqlalchemy as sa

revision = "0003_verification"
down_revision = "0002_core_schema"
branch_labels = None
depends_on = None


def common():
    return [
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    ]


def upgrade():
    op.create_table(
        "verification_sessions",
        *common(),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.Column("sender_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("recipient_id", sa.Uuid(), sa.ForeignKey("users.id")),
        sa.Column("recipient_label", sa.String(120), nullable=False),
        sa.Column("amount_vnd", sa.BigInteger(), nullable=False),
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True)),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("questions", sa.JSON(), nullable=False),
        sa.Column("counter_questions", sa.JSON(), nullable=False),
        sa.Column("responses", sa.JSON(), nullable=False),
        sa.Column("two_way", sa.Boolean(), nullable=False),
        sa.Column("analysis", sa.JSON(), nullable=False),
        sa.Column("analysis_error", sa.String(300), nullable=False),
        sa.Column("analysis_running", sa.Boolean(), nullable=False),
        sa.Column("analysis_started_at", sa.DateTime(timezone=True)),
        sa.Column("analysis_attempts", sa.Integer(), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True)),
        sa.Column("decided_by", sa.Uuid()),
        sa.Column("remember_related", sa.Boolean(), nullable=False),
    )
    for col in ("created_at", "sender_id", "recipient_id", "status"):
        op.create_index(
            "ix_verification_sessions_" + col, "verification_sessions", [col]
        )
    op.create_table(
        "verification_invitations",
        *common(),
        sa.Column(
            "session_id",
            sa.Uuid(),
            sa.ForeignKey("verification_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("guest_hash", sa.String(64), unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("redeemed_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("intended_recipient_id", sa.Uuid()),
    )
    op.create_table(
        "verification_events",
        *common(),
        sa.Column(
            "session_id",
            sa.Uuid(),
            sa.ForeignKey("verification_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("actor_id", sa.Uuid()),
        sa.Column("actor_role", sa.String(16), nullable=False),
        sa.Column("action", sa.String(48), nullable=False),
        sa.Column("detail", sa.JSON(), nullable=False),
    )
    for table in ("verification_invitations", "verification_events"):
        for col in ("created_at", "session_id"):
            op.create_index(f"ix_{table}_{col}", table, [col])


def downgrade():
    for table in (
        "verification_events",
        "verification_invitations",
        "verification_sessions",
    ):
        op.drop_table(table)
