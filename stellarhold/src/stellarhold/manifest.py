"""Escrow project manifest: validation, normalisation and deterministic hashing.

The manifest is the human-readable contract between a client (funder) and a
worker (contractor): who gets paid, how much, in which milestones, and by when.
StellarHold anchors a SHA-256 hash of the normalised manifest in the Stellar
transaction memo of every funding transaction, so the exact terms are
committed on-chain without publishing personal details.

Only the Stellar native asset (XLM) is supported in v1. Keeping the asset list
explicit avoids silently escrowing an asset the worker cannot spend.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from stellar_sdk import StrKey

SUPPORTED_VERSION = 1
SUPPORTED_ASSET = "native"


class ManifestError(ValueError):
    """Raised when an escrow manifest is invalid."""


def parse_deadline(value: str) -> datetime:
    """Parse an ISO-8601 timestamp that must carry a timezone; return UTC."""
    if not isinstance(value, str) or not value.strip():
        raise ManifestError("deadline must be an ISO-8601 timestamp string")
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ManifestError(f"deadline is not ISO-8601: {value!r}") from exc
    if dt.tzinfo is None:
        raise ManifestError(f"deadline must include a timezone (e.g. ...Z): {value!r}")
    return dt.astimezone(timezone.utc)


def format_deadline(dt: datetime) -> str:
    """Normalise a datetime to second-precision UTC ISO-8601 with a trailing Z."""
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def format_amount(value: Decimal | str | int) -> str:
    """Validate a Stellar amount and return it with 7 decimal places (stroops)."""
    try:
        dec = Decimal(str(value))
    except InvalidOperation as exc:
        raise ManifestError(f"amount is not a number: {value!r}") from exc
    if not dec.is_finite():
        raise ManifestError(f"amount is not finite: {value!r}")
    if dec <= 0:
        raise ManifestError("amount must be greater than zero")
    if dec.as_tuple().exponent < -7:
        raise ManifestError("amount supports at most 7 decimal places (1 stroop)")
    return f"{dec:.7f}"


@dataclass(frozen=True)
class Milestone:
    id: str
    title: str
    amount: str
    deadline: str

    def deadline_dt(self) -> datetime:
        return parse_deadline(self.deadline)

    def deadline_epoch(self) -> int:
        return int(self.deadline_dt().timestamp())

    def amount_decimal(self) -> Decimal:
        return Decimal(self.amount)

    def normalised(self) -> dict[str, str]:
        m_id = self.id.strip()
        if not m_id:
            raise ManifestError("milestone id must not be empty")
        if "|" in m_id:
            raise ManifestError("milestone id must not contain '|'")
        return {
            "id": m_id,
            "title": self.title.strip(),
            "amount": format_amount(self.amount),
            "deadline": format_deadline(self.deadline_dt()),
        }

    def to_dict(self) -> dict[str, str]:
        return self.normalised()

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Milestone":
        for key in ("id", "title", "amount", "deadline"):
            if key not in data:
                raise ManifestError(f"milestone is missing field {key!r}")
        return cls(
            id=str(data["id"]),
            title=str(data["title"]),
            amount=str(data["amount"]),
            deadline=str(data["deadline"]),
        )


@dataclass
class Project:
    project: str
    client: str
    worker: str
    milestones: list[Milestone]
    asset: str = SUPPORTED_ASSET
    version: int = SUPPORTED_VERSION
    extra: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        # allow callers to pass milestones either as Milestone objects or raw dicts
        self.milestones = [
            m if isinstance(m, Milestone) else Milestone.from_dict(m) for m in self.milestones
        ]

    # -- validation -----------------------------------------------------
    def validate(self) -> None:
        if self.version != SUPPORTED_VERSION:
            raise ManifestError(f"unsupported manifest version: {self.version}")
        if not self.project.strip():
            raise ManifestError("project name must not be empty")
        if not StrKey.is_valid_ed25519_public_key(self.client):
            raise ManifestError(f"client is not a valid Stellar public key: {self.client!r}")
        if not StrKey.is_valid_ed25519_public_key(self.worker):
            raise ManifestError(f"worker is not a valid Stellar public key: {self.worker!r}")
        if self.client == self.worker:
            raise ManifestError("client and worker must be different accounts")
        if self.asset != SUPPORTED_ASSET:
            raise ManifestError(f"unsupported asset {self.asset!r}: v1 supports only 'native' (XLM)")
        if not self.milestones:
            raise ManifestError("at least one milestone is required")
        seen: set[str] = set()
        for ms in self.milestones:
            norm = ms.normalised()
            if norm["id"] in seen:
                raise ManifestError(f"duplicate milestone id: {norm['id']}")
            seen.add(norm["id"])
            if not norm["title"]:
                raise ManifestError(f"milestone {norm['id']} needs a title")

    # -- serialisation --------------------------------------------------
    def normalised(self) -> dict[str, Any]:
        self.validate()
        return {
            "version": SUPPORTED_VERSION,
            "project": self.project.strip(),
            "client": self.client,
            "worker": self.worker,
            "asset": SUPPORTED_ASSET,
            "milestones": [ms.normalised() for ms in self.milestones],
        }

    def to_dict(self) -> dict[str, Any]:
        return self.normalised()

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Project":
        for key in ("project", "client", "worker", "milestones"):
            if key not in data:
                raise ManifestError(f"manifest is missing field {key!r}")
        if not isinstance(data["milestones"], list):
            raise ManifestError("milestones must be a list")
        project = cls(
            project=str(data["project"]),
            client=str(data["client"]),
            worker=str(data["worker"]),
            asset=str(data.get("asset", SUPPORTED_ASSET)),
            version=int(data.get("version", SUPPORTED_VERSION)),
            milestones=[Milestone.from_dict(m) for m in data["milestones"]],
        )
        project.validate()
        return project

    # -- deterministic hashing -----------------------------------------
    def canonical_bytes(self) -> bytes:
        """Stable byte representation used for the on-chain memo hash."""
        payload = self.normalised()
        return json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode(
            "utf-8"
        )

    def manifest_hash(self) -> bytes:
        return hashlib.sha256(self.canonical_bytes()).digest()

    def manifest_hash_hex(self) -> str:
        return self.manifest_hash().hex()

    def milestone(self, milestone_id: str) -> Milestone:
        for ms in self.milestones:
            if ms.id == milestone_id:
                return ms
        raise ManifestError(f"unknown milestone id: {milestone_id}")


def load_manifest(path: str) -> Project:
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        raise ManifestError("manifest root must be a JSON object")
    return Project.from_dict(data)


def save_manifest(project: Project, path: str) -> None:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(project.to_dict(), fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def parse_milestone_spec(spec: str) -> Milestone:
    """Parse ``ID|TITLE|AMOUNT|DEADLINE`` from the CLI."""
    parts = spec.split("|")
    if len(parts) != 4:
        raise ManifestError(
            "milestone must look like ID|TITLE|AMOUNT|DEADLINE, e.g. "
            "M1|Wireframes|25|2026-12-25T09:00:00Z"
        )
    m_id, title, amount, deadline = (p.strip() for p in parts)
    return Milestone(id=m_id, title=title, amount=format_amount(amount), deadline=format_deadline(parse_deadline(deadline)))
