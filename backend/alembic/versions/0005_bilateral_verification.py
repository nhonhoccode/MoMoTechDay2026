"""Linked bilateral questions, participant confirmations and human decision context."""

import uuid
from alembic import op
import sqlalchemy as sa

revision = "0005_bilateral_verification"
down_revision = "0004_session_chat"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "verification_sessions",
        sa.Column(
            "participant_confirmations", sa.JSON(), nullable=False, server_default="{}"
        ),
    )
    op.add_column(
        "verification_sessions",
        sa.Column("decision_context", sa.JSON(), nullable=False, server_default="{}"),
    )
    questions = op.create_table(
        "verification_questions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "session_id",
            sa.Uuid(),
            sa.ForeignKey("verification_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("asker_role", sa.String(16), nullable=False),
        sa.Column("client_question_id", sa.Uuid(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text()),
        sa.Column("answer_revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("answered_at", sa.DateTime(timezone=True)),
        sa.Column(
            "review_status", sa.String(24), nullable=False, server_default="unanswered"
        ),
        sa.Column("review_note", sa.String(500), nullable=False, server_default=""),
        sa.Column("reviewed_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "session_id",
            "asker_role",
            "client_question_id",
            name="uq_verification_question_client",
        ),
    )
    for col in ("session_id", "created_at"):
        op.create_index(
            "ix_verification_questions_" + col, "verification_questions", [col]
        )
    op.add_column(
        "verification_messages",
        sa.Column("kind", sa.String(20), nullable=False, server_default="text"),
    )
    op.add_column(
        "verification_messages",
        sa.Column(
            "question_id",
            sa.Uuid(),
            sa.ForeignKey("verification_questions.id", ondelete="SET NULL"),
        ),
    )
    op.add_column(
        "verification_messages",
        sa.Column("details", sa.JSON(), nullable=False, server_default="{}"),
    )
    bind = op.get_bind()
    # Preserve the opening questions and legacy answers already present in older rooms.
    sessions = bind.execute(
        sa.text(
            "SELECT id, questions, responses, created_at, updated_at FROM verification_sessions WHERE status <> 'DRAFT' AND deleted_at IS NULL"
        )
    ).mappings()
    for s in sessions:
        for i, text in enumerate(s["questions"] or []):
            qid = uuid.uuid5(uuid.NAMESPACE_URL, f"{s['id']}:question:opener:{i}")
            mid = uuid.uuid5(uuid.NAMESPACE_URL, f"{s['id']}:opener:{i}")
            answers = (s["responses"] or {}).get("recipient", [])
            answer = answers[i] if i < len(answers) else None
            bind.execute(
                questions.insert().values(
                    id=qid,
                    session_id=s["id"],
                    asker_role="sender",
                    client_question_id=mid,
                    question=text,
                    answer=answer,
                    answer_revision=1 if answer else 0,
                    answered_at=s["updated_at"] if answer else None,
                    review_status="awaiting_review" if answer else "unanswered",
                    created_at=s["created_at"],
                    updated_at=s["updated_at"],
                )
            )
            bind.execute(
                sa.text(
                    "UPDATE verification_messages SET kind='question', question_id=:qid WHERE session_id=:sid AND sender_role='sender' AND client_message_id=:mid"
                ),
                {"qid": qid, "sid": s["id"], "mid": mid},
            )


def downgrade():
    op.drop_column("verification_messages", "question_id")
    op.drop_column("verification_messages", "details")
    op.drop_column("verification_messages", "kind")
    op.drop_table("verification_questions")
    op.drop_column("verification_sessions", "decision_context")
    op.drop_column("verification_sessions", "participant_confirmations")
