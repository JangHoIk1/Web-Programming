import hashlib
import json

import pytest
from stellar_sdk import Keypair

from stellarhold.manifest import (
    ManifestError,
    Milestone,
    Project,
    format_amount,
    parse_deadline,
    parse_milestone_spec,
)

CLIENT = Keypair.random().public_key
WORKER = Keypair.random().public_key


def make_project(**overrides):
    data = {
        "version": 1,
        "project": "Landing page redesign",
        "client": CLIENT,
        "worker": WORKER,
        "asset": "native",
        "milestones": [
            {"id": "M1", "title": "Wireframes", "amount": "25", "deadline": "2026-12-25T09:00:00Z"},
            {"id": "M2", "title": "Build", "amount": "50.5", "deadline": "2026-12-28T09:00:00Z"},
        ],
    }
    data.update(overrides)
    return Project.from_dict(data)


def test_from_dict_normalises_amounts_and_deadlines():
    project = make_project()
    out = project.to_dict()
    assert out["milestones"][0]["amount"] == "25.0000000"
    assert out["milestones"][1]["amount"] == "50.5000000"
    assert out["milestones"][0]["deadline"] == "2026-12-25T09:00:00Z"
    assert out["asset"] == "native"


def test_manifest_hash_is_deterministic_and_matches_sha256_of_canonical_json():
    project = make_project()
    digest = project.manifest_hash()
    assert len(digest) == 32
    assert digest.hex() == project.manifest_hash_hex()
    canonical = json.dumps(project.to_dict(), ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    assert hashlib.sha256(canonical).digest() == digest


def test_manifest_hash_ignores_input_formatting_and_timezone_spelling():
    a = make_project()
    b = make_project(
        milestones=[
            {"id": "M1", "title": " Wireframes ", "amount": "25.0", "deadline": "2026-12-25T18:00:00+09:00"},
            {"id": "M2", "title": "Build", "amount": "50.5000000", "deadline": "2026-12-28T09:00:00+00:00"},
        ]
    )
    assert a.manifest_hash_hex() == b.manifest_hash_hex()


def test_manifest_hash_changes_when_terms_change():
    a = make_project()
    b = make_project(
        milestones=[
            {"id": "M1", "title": "Wireframes", "amount": "26", "deadline": "2026-12-25T09:00:00Z"},
            {"id": "M2", "title": "Build", "amount": "50.5", "deadline": "2026-12-28T09:00:00Z"},
        ]
    )
    assert a.manifest_hash_hex() != b.manifest_hash_hex()


@pytest.mark.parametrize(
    "overrides, match",
    [
        ({"client": "not-a-key"}, "client is not a valid"),
        ({"worker": CLIENT}, "must be different"),
        ({"asset": "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"}, "unsupported asset"),
        ({"milestones": []}, "at least one milestone"),
        (
            {
                "milestones": [
                    {"id": "M1", "title": "A", "amount": "1", "deadline": "2026-12-25T09:00:00Z"},
                    {"id": "M1", "title": "B", "amount": "2", "deadline": "2026-12-26T09:00:00Z"},
                ]
            },
            "duplicate milestone",
        ),
        (
            {"milestones": [{"id": "M1", "title": "A", "amount": "-1", "deadline": "2026-12-25T09:00:00Z"}]},
            "greater than zero",
        ),
        (
            {"milestones": [{"id": "M1", "title": "A", "amount": "1.12345678", "deadline": "2026-12-25T09:00:00Z"}]},
            "7 decimal places",
        ),
        (
            {"milestones": [{"id": "M1", "title": "A", "amount": "1", "deadline": "25/12/2026 09:00"}]},
            "ISO-8601",
        ),
        (
            {"milestones": [{"id": "M1", "title": "A", "amount": "1", "deadline": "2026-12-25T09:00:00"}]},
            "timezone",
        ),
    ],
)
def test_invalid_manifests_are_rejected(overrides, match):
    with pytest.raises(ManifestError, match=match):
        make_project(**overrides)


def test_format_amount_and_parse_deadline_helpers():
    assert format_amount("0.0000001") == "0.0000001"
    assert format_amount(3) == "3.0000000"
    dt = parse_deadline("2026-12-25T18:00:00+09:00")
    assert dt.timestamp() == parse_deadline("2026-12-25T09:00:00Z").timestamp()
    with pytest.raises(ManifestError):
        format_amount("0")
    with pytest.raises(ManifestError):
        format_amount("abc")


def test_parse_milestone_spec():
    ms = parse_milestone_spec("M1|Wireframes|25|2026-12-25T09:00:00Z")
    assert ms == Milestone(id="M1", title="Wireframes", amount="25.0000000", deadline="2026-12-25T09:00:00Z")
    assert ms.deadline_epoch() == int(parse_deadline("2026-12-25T09:00:00Z").timestamp())
    with pytest.raises(ManifestError):
        parse_milestone_spec("M1|Wireframes|25")
