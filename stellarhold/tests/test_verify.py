import base64
import json

import pytest
from stellar_sdk import Keypair
from stellar_sdk.exceptions import BadRequestError, ConnectionError as SdkConnectionError

from stellarhold import cli, escrow
from stellarhold.manifest import Project

CLIENT = Keypair.random().public_key
WORKER = Keypair.random().public_key


def make_project():
    return Project.from_dict(
        {
            "version": 1,
            "project": "Anchor test",
            "client": CLIENT,
            "worker": WORKER,
            "asset": "native",
            "milestones": [
                {"id": "M1", "title": "A", "amount": "25", "deadline": "2026-12-25T09:00:00Z"},
            ],
        }
    )


class FakeResponse:
    """Minimal requests.Response stand-in for stellar_sdk exceptions."""

    def __init__(self, payload, status_code=400):
        self._payload = payload
        self.status_code = status_code
        self.text = json.dumps(payload)

    def json(self):
        return self._payload


def rejected(payload=None):
    return BadRequestError(FakeResponse(payload or {"result_codes": {"transaction": "tx_failed", "operations": ["op_cannot_claim"]}}))


def project_with_amount(amount):
    return Project.from_dict(
        {
            "version": 1,
            "project": "Anchor test",
            "client": CLIENT,
            "worker": WORKER,
            "asset": "native",
            "milestones": [
                {"id": "M1", "title": "A", "amount": amount, "deadline": "2026-12-25T09:00:00Z"},
            ],
        }
    )


def funding_record(project, **overrides):
    record = {
        "hash": "ab" * 32,
        "successful": True,
        "ledger": 123,
        "created_at": "2026-12-20T11:34:30Z",
        "memo_type": "hash",
        "memo": base64.b64encode(project.manifest_hash()).decode(),
    }
    record.update(overrides)
    return record


def test_anchor_check_accepts_matching_hash_memo():
    project = make_project()
    res = escrow.anchor_check(funding_record(project), project.manifest_hash_hex())
    assert res["verified"] is True
    assert res["on_chain_memo_hex"] == project.manifest_hash_hex()
    assert res["memo_type"] == "hash"


def test_anchor_check_rejects_wrong_hash():
    project = make_project()
    other = project_with_amount("99")
    res = escrow.anchor_check(funding_record(project), other.manifest_hash_hex())
    assert res["verified"] is False
    assert res["on_chain_memo_hex"] == project.manifest_hash_hex()
    assert res["expected_manifest_hash_hex"] == other.manifest_hash_hex()


def test_anchor_check_rejects_missing_text_memo_and_failed_tx():
    project = make_project()
    no_memo = escrow.anchor_check(funding_record(project, memo_type="none", memo=None), project.manifest_hash_hex())
    assert no_memo["verified"] is False and no_memo["on_chain_memo_hex"] is None

    text_memo = escrow.anchor_check(funding_record(project, memo_type="text", memo="hello"), project.manifest_hash_hex())
    assert text_memo["verified"] is False

    short_memo = escrow.anchor_check(
        funding_record(project, memo=base64.b64encode(b"short").decode()), project.manifest_hash_hex()
    )
    assert short_memo["verified"] is False

    failed = escrow.anchor_check(funding_record(project, successful=False), project.manifest_hash_hex())
    assert failed["verified"] is False


class FakeTxServer:
    horizon_url = "https://horizon-testnet.stellar.org"

    def __init__(self, records):
        self.records = records

    def transactions(self):
        return self

    def transaction(self, tx_hash):
        self._hash = tx_hash
        return self

    def call(self):
        from stellar_sdk.exceptions import NotFoundError

        if self._hash not in self.records:
            raise NotFoundError(FakeResponse({"status": 404}, status_code=404))
        return self.records[self._hash]


def test_verify_manifest_anchor_reads_horizon_and_reports_missing():
    project = make_project()
    server = FakeTxServer({"ab" * 32: funding_record(project)})
    ok = escrow.verify_manifest_anchor(server, project, "ab" * 32)
    assert ok["verified"] is True
    assert ok["explorer"].endswith("/tx/" + "ab" * 32)

    missing = escrow.verify_manifest_anchor(server, project, "cd" * 32)
    assert missing["verified"] is False
    assert missing["error"] == "transaction_not_found"


def test_retryable_errors_are_classified():
    assert escrow._is_retryable(TimeoutError("x")) is True
    assert escrow._is_retryable(ConnectionResetError("x")) is True
    assert escrow._is_retryable(SdkConnectionError("boom")) is True

    bad = rejected({"result_codes": {"transaction": "tx_failed"}})
    assert escrow._is_retryable(bad) is False
    from stellar_sdk.exceptions import NotFoundError

    assert escrow._is_retryable(NotFoundError(FakeResponse({"status": 404}, status_code=404))) is False


def test_submit_retries_transient_failures_then_succeeds():
    calls = {"n": 0}

    class FlakyServer:
        def submit_transaction(self, envelope):
            calls["n"] += 1
            if calls["n"] < 3:
                raise SdkConnectionError("horizon hiccup")
            return {"hash": "ef" * 32, "ledger": 9, "successful": True, "result_xdr": ""}

    slept = []
    result = escrow._submit(FlakyServer(), object(), attempts=3, backoff=0.5, sleep=slept.append)
    assert calls["n"] == 3
    assert result.tx_hash == "ef" * 32
    assert slept == [0.5, 1.0]


def test_submit_does_not_retry_a_rejected_operation():
    calls = {"n": 0}

    class RejectingServer:
        def submit_transaction(self, envelope):
            calls["n"] += 1
            raise rejected()

    with pytest.raises(BadRequestError):
        escrow._submit(RejectingServer(), object(), attempts=3, sleep=lambda s: None)
    assert calls["n"] == 1


def test_cli_plan_json_with_fixed_now(tmp_path, capsys):
    project = make_project()
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps(project.to_dict()), encoding="utf-8")
    code = cli.main(["--network", "testnet", "plan", str(manifest), "--json", "--now", "2026-12-25T08:00:00Z"])
    assert code == 0
    out = json.loads(capsys.readouterr().out)
    assert out["milestones"][0]["who_can_claim"] == "worker"
    assert out["milestones"][0]["time_until_deadline"] == "1h 0m left"
    assert out["totals"]["total_xlm"] == "25.0000000"


def test_cli_verify_against_fake_server(tmp_path, capsys, monkeypatch):
    project = make_project()
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps(project.to_dict()), encoding="utf-8")
    state = {
        "milestones": {"M1": {"balance_id": "00" * 36, "tx_hash": "ab" * 32}},
        "manifest_hash_hex": project.manifest_hash_hex(),
    }
    (tmp_path / "manifest.json.state.json").write_text(json.dumps(state), encoding="utf-8")
    server = FakeTxServer({"ab" * 32: funding_record(project)})
    monkeypatch.setattr(escrow, "make_server", lambda network, horizon: server)
    code = cli.main(["verify", str(manifest), "--json"])
    captured = capsys.readouterr().out
    assert code == 0
    payload = json.loads(captured)
    assert payload["all_verified"] is True
    assert payload["rows"][0]["milestone"] == "M1"

    # a manifest whose terms changed no longer matches the on-chain memo
    other = project_with_amount("26")
    manifest.write_text(json.dumps(other.to_dict()), encoding="utf-8")
    code = cli.main(["verify", str(manifest), "--json"])
    assert code == 1
    assert json.loads(capsys.readouterr().out)["all_verified"] is False


def test_cli_hash_and_plan_smoke_on_committed_examples(capsys):
    code = cli.main(["hash", "examples/demo_project.json"])
    assert code == 0
    assert capsys.readouterr().out.strip() == "ca553df112524cbdf1b3a267e099a96d553c28c8398257689178c7b3dafc1640"

    code = cli.main(["plan", "examples/demo_project.json"])
    assert code == 0
    text = capsys.readouterr().out
    assert "M1" in text and "M2" in text and "claimable by" in text
