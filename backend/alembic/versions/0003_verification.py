"""An Tâm verification sessions, invitations and audit timeline."""

from alembic import op
from app.models.verification import VerificationSession, Invitation, VerificationEvent

revision = "0003_verification"
down_revision = "0002_core_schema"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    for model in (VerificationSession, Invitation, VerificationEvent):
        model.__table__.create(bind)


def downgrade():
    for model in (VerificationEvent, Invitation, VerificationSession):
        model.__table__.drop(op.get_bind())
