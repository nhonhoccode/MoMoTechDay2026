from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional


@dataclass
class IntelResult:
    """One verdict from one evidence provider. `status` is never faked."""

    source: str
    source_name: str
    # available   -> the source answered
    # unconfigured-> needs an API key that is not set
    # unavailable -> network/feed failure
    # not_applicable
    status: str
    # phishing | malware | suspicious | clean | unknown | no_record
    verdict: str = "unknown"
    confidence: int = 0
    detail: str = ""
    evidence: dict[str, Any] = field(default_factory=dict)
    reference_url: str = ""
    checked_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    first_seen: Optional[str] = None
    last_seen: Optional[str] = None

    def dict(self) -> dict:
        return asdict(self)
