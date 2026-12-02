"""Persistent ordered messages for real-time verification rooms."""

from alembic import op
import sqlalchemy as sa

revision = "0004_session_chat"
down_revision = "0003_verification"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "verification_sessions",
        sa.Column("chat_sequence", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_table(
        "verification_messages",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "session_id",
            sa.Uuid(),
            sa.ForeignKey("verification_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("sender_role", sa.String(16), nullable=False),
        sa.Column("sender_id", sa.Uuid(), sa.ForeignKey("users.id")),
        sa.Column("client_message_id", sa.Uuid(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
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
        sa.UniqueConstraint("session_id", "sequence", name="uq_room_message_sequence"),
        sa.UniqueConstraint(
            "session_id",
            "sender_role",
            "client_message_id",
            name="uq_room_client_message",
        ),
    )
    op.create_index(
        "ix_verification_messages_session_id", "verification_messages", ["session_id"]
    )
    op.create_index(
        "ix_verification_messages_created_at", "verification_messages", ["created_at"]
    )


def downgrade():
    op.drop_table("verification_messages")
    op.drop_column("verification_sessions", "chat_sequence")
