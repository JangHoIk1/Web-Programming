"""StellarHold escrow operations built on Stellar's native Claimable Balances.

A milestone is funded by locking ``amount`` XLM into a claimable balance with
two claimants and pure time predicates:

* the worker may claim **while ledger close time < deadline**
  (``ClaimPredicate.predicate_before_absolute_time``);
* the client (funder) may claim **from the deadline onwards**
  (``not(before(deadline))``), which is the automatic refund.

No custodian, no smart contract, no expiry cron: Stellar consensus enforces
both branches of the rule. The only thing anchored on-chain besides the money
is a 32-byte SHA-256 hash of the manifest, stored in the funding transaction memo.
"""

from __future__ import annotations

import base64
import time
from dataclasses import dataclass
from typing import Any

from stellar_sdk import (
    Asset,
    Claimant,
    ClaimPredicate,
    Keypair,
    Network,
    Server,
    TransactionBuilder,
    TransactionEnvelope,
)
from stellar_sdk.exceptions import BadRequestError, BadResponseError, NotFoundError
from stellar_sdk.xdr import TransactionResult

from .manifest import Project, format_amount
from .planner import describe_claimants

HORIZON_URLS = {
    "testnet": "https://horizon-testnet.stellar.org",
    "public": "https://horizon.stellar.org",
}
NETWORK_PASSPHRASES = {
    "testnet": Network.TESTNET_NETWORK_PASSPHRASE,
    "public": Network.PUBLIC_NETWORK_PASSPHRASE,
}
EXPLORER_URLS = {
    "testnet": "https://stellar.expert/explorer/testnet",
    "public": "https://stellar.expert/explorer/public",
}
FRIENDBOT_URL = "https://friendbot.stellar.org"


def network_passphrase(network: str) -> str:
    try:
        return NETWORK_PASSPHRASES[network]
    except KeyError as exc:
        raise ValueError(f"unknown network {network!r}; use 'testnet' or 'public'") from exc


def make_server(network: str = "testnet", horizon_url: str | None = None) -> Server:
    url = horizon_url or HORIZON_URLS[network]
    return Server(url)


def explorer_tx(network: str, tx_hash: str) -> str:
    return f"{EXPLORER_URLS[network]}/tx/{tx_hash}"


def explorer_account(network: str, public_key: str) -> str:
    return f"{EXPLORER_URLS[network]}/account/{public_key}"


# ---------------------------------------------------------------------------
# Predicates
# ---------------------------------------------------------------------------
def deadline_predicates(deadline_epoch: int) -> tuple[ClaimPredicate, ClaimPredicate]:
    """Return ``(worker_predicate, client_refund_predicate)`` for a deadline.

    ``before_absolute_time`` is true while the ledger close time is strictly
    before ``deadline_epoch``; negating it yields "at or after the deadline",
    so the two predicates partition all time with no gap and no overlap.
    """
    worker_pred = ClaimPredicate.predicate_before_absolute_time(deadline_epoch)
    client_pred = ClaimPredicate.predicate_not(
        ClaimPredicate.predicate_before_absolute_time(deadline_epoch)
    )
    return worker_pred, client_pred


def build_claimants(
    client_public: str, worker_public: str, deadline_epoch: int
) -> list[Claimant]:
    worker_pred, client_pred = deadline_predicates(deadline_epoch)
    return [
        Claimant(destination=worker_public, predicate=worker_pred),
        Claimant(destination=client_public, predicate=client_pred),
    ]


# ---------------------------------------------------------------------------
# Transaction builders (pure: no network except account sequence/fee load)
# ---------------------------------------------------------------------------
def build_create_balance_tx(
    server: Server,
    source_public: str,
    worker_public: str,
    amount: str,
    deadline_epoch: int,
    memo_hash: bytes | None = None,
    network: str = "testnet",
    timeout: int = 300,
) -> TransactionEnvelope:
    source_account = server.load_account(source_public)
    base_fee = server.fetch_base_fee()
    builder = TransactionBuilder(
        source_account=source_account,
        network_passphrase=network_passphrase(network),
        base_fee=base_fee,
    )
    builder.append_create_claimable_balance_op(
        asset=Asset.native(),
        amount=format_amount(amount),
        claimants=build_claimants(source_public, worker_public, int(deadline_epoch)),
    )
    if memo_hash is not None:
        if len(memo_hash) != 32:
            raise ValueError("memo_hash must be exactly 32 bytes (SHA-256)")
        builder.add_hash_memo(memo_hash)
    builder.set_timeout(timeout)
    return builder.build()


def build_claim_tx(
    server: Server,
    claimant_public: str,
    balance_id: str,
    network: str = "testnet",
    timeout: int = 300,
) -> TransactionEnvelope:
    source_account = server.load_account(claimant_public)
    base_fee = server.fetch_base_fee()
    builder = TransactionBuilder(
        source_account=source_account,
        network_passphrase=network_passphrase(network),
        base_fee=base_fee,
    )
    builder.append_claim_claimable_balance_op(balance_id=balance_id)
    builder.set_timeout(timeout)
    return builder.build()


def extract_balance_id(result_xdr: str) -> str | None:
    """Pull the created claimable balance id out of a TransactionResult XDR.

    Returns the 72-character hex id Horizon uses, or ``None`` if this result
    does not contain a successful CREATE_CLAIMABLE_BALANCE operation.
    """
    try:
        tx_result = TransactionResult.from_xdr(result_xdr)
    except Exception:  # pragma: no cover - defensive against SDK shape changes
        return None
    op_results = getattr(tx_result.result, "results", None) or []
    for op_result in op_results:
        inner = getattr(op_result, "tr", None)
        if inner is None:
            continue
        ccb = getattr(inner, "create_claimable_balance_result", None)
        if ccb is None:
            continue
        balance_id = getattr(ccb, "balance_id", None)
        if balance_id is None:
            continue
        v0 = getattr(balance_id, "v0", None)
        digest = getattr(v0, "hash", None)
        if digest is None:
            continue
        raw = bytes(digest)
        type_int = int(getattr(balance_id, "type", 0))
        return f"{type_int:08x}{raw.hex()}"
    return None


# ---------------------------------------------------------------------------
# High level operations
# ---------------------------------------------------------------------------
@dataclass
class SubmitResult:
    tx_hash: str
    ledger: int
    successful: bool
    result_xdr: str
    response: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "tx_hash": self.tx_hash,
            "ledger": self.ledger,
            "successful": self.successful,
        }


def _is_retryable(exc: Exception) -> bool:
    """True for transient transport failures; a rejected operation is final."""
    if isinstance(exc, (BadRequestError, NotFoundError)):
        return False
    if type(exc).__name__ in {
        "ConnectionError",
        "Timeout",
        "ReadTimeout",
        "ConnectTimeout",
        "TimeoutError",
        "RemoteDisconnected",
    }:
        return True
    return isinstance(exc, OSError)


def _submit(
    server: Server,
    envelope: TransactionEnvelope,
    *,
    attempts: int = 3,
    backoff: float = 1.5,
    sleep=time.sleep,
) -> SubmitResult:
    """Submit a signed envelope, retrying only transient network failures.

    Horizon occasionally answers 5xx / drops a connection during ledger
    close; a deterministic rejection (``op_cannot_claim`` etc.) raises
    ``BadRequestError`` straight away and is never retried.
    """
    for attempt in range(1, max(1, attempts) + 1):
        try:
            response = server.submit_transaction(envelope)
            return SubmitResult(
                tx_hash=response["hash"],
                ledger=int(response.get("ledger", 0)),
                successful=bool(response.get("successful", False)),
                result_xdr=response.get("result_xdr", ""),
                response=response,
            )
        except Exception as exc:  # noqa: BLE001 - re-raised below when final
            if attempt >= attempts or not _is_retryable(exc):
                raise
            sleep(backoff * attempt)
    raise RuntimeError("unreachable")  # pragma: no cover


def find_balance_id_from_tx(server: Server, tx_hash: str) -> str | None:
    """Fallback: read the created balance id from Horizon operation records."""
    try:
        ops = server.operations().for_transaction(tx_hash).call()
    except Exception:  # pragma: no cover - network dependent
        return None
    for record in ops.get("_embedded", {}).get("records", []):
        if record.get("type") == "create_claimable_balance" and record.get("balance_id"):
            return record["balance_id"]
    return None


def create_milestone_balance(
    server: Server,
    client_keypair: Keypair,
    worker_public: str,
    amount: str,
    deadline_epoch: int,
    memo_hash: bytes | None = None,
    network: str = "testnet",
) -> dict[str, Any]:
    """Fund one milestone as a claimable balance and return its receipt."""
    envelope = build_create_balance_tx(
        server=server,
        source_public=client_keypair.public_key,
        worker_public=worker_public,
        amount=amount,
        deadline_epoch=deadline_epoch,
        memo_hash=memo_hash,
        network=network,
    )
    envelope.sign(client_keypair)
    result = _submit(server, envelope)
    if not result.successful:
        raise BadResponseError(result.response)
    balance_id = extract_balance_id(result.result_xdr) or find_balance_id_from_tx(
        server, result.tx_hash
    )
    if balance_id is None:
        raise RuntimeError(f"could not read claimable balance id from tx {result.tx_hash}")
    return {
        "balance_id": balance_id,
        "tx_hash": result.tx_hash,
        "ledger": result.ledger,
        "explorer": explorer_tx(network, result.tx_hash),
    }


def claim_balance(
    server: Server,
    claimant_keypair: Keypair,
    balance_id: str,
    network: str = "testnet",
) -> dict[str, Any]:
    """Claim (or, for the client after the deadline, refund) a balance."""
    envelope = build_claim_tx(
        server=server,
        claimant_public=claimant_keypair.public_key,
        balance_id=balance_id,
        network=network,
    )
    envelope.sign(claimant_keypair)
    result = _submit(server, envelope)
    if not result.successful:
        raise BadResponseError(result.response)
    return {
        "tx_hash": result.tx_hash,
        "ledger": result.ledger,
        "explorer": explorer_tx(network, result.tx_hash),
    }


def submit_claim_expecting_failure(
    server: Server,
    claimant_keypair: Keypair,
    balance_id: str,
    network: str = "testnet",
) -> dict[str, Any]:
    """Submit a claim and return the network's rejection instead of raising.

    Used by tests/demos to prove a predicate is enforced: e.g. the client
    trying to refund before the deadline, or the worker claiming after it.
    """
    envelope = build_claim_tx(
        server=server,
        claimant_public=claimant_keypair.public_key,
        balance_id=balance_id,
        network=network,
    )
    envelope.sign(claimant_keypair)
    try:
        response = server.submit_transaction(envelope)
    except BadRequestError as exc:
        extras = getattr(exc, "extras", None) or {}
        result_codes = extras.get("result_codes") or {}
        return {
            "rejected": True,
            "sent_at_unix": int(__import__("time").time()),
            "result_codes": result_codes,
            "detail": "Horizon rejected the transaction: "
            + ", ".join(
                [f"transaction={result_codes.get('transaction')}"]
                + [f"operation={code}" for code in result_codes.get("operations", [])]
            ),
        }
    return {
        "rejected": False,
        "tx_hash": response.get("hash"),
        "successful": bool(response.get("successful", False)),
    }


def fetch_balance(server: Server, balance_id: str) -> dict[str, Any] | None:
    """Return the live Horizon claimable balance record, or ``None`` if spent/missing."""
    try:
        return server.claimable_balances().claimable_balance(balance_id).call()
    except NotFoundError:
        return None


def _fetch_balance_transactions(server: Server, balance_id: str) -> list[dict[str, Any]]:
    """Read every transaction that touched a claimable balance (create + claim)."""
    import json
    import urllib.request

    base = getattr(server, "horizon_url", None) or HORIZON_URLS["testnet"]
    url = f"{base.rstrip('/')}/claimable_balances/{balance_id}/transactions?order=asc&limit=50"
    req = urllib.request.Request(
        url, headers={"User-Agent": "stellarhold/0.1", "Accept": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8")).get("_embedded", {}).get("records", [])
    except Exception:  # pragma: no cover - network dependent
        return []


def describe_balance(
    server: Server,
    balance_id: str,
    client: str | None = None,
    worker: str | None = None,
) -> dict[str, Any]:
    """Classify a balance's current on-chain state for status reporting.

    * ``claimable``             – still open on ledger, with its claimants/predicates
    * ``claimed_by_worker``     – worker claimed it (or ``claimed`` when unknown)
    * ``refunded_to_client``    – funder reclaimed it after the deadline
    * ``spent_or_missing``      – spent but history could not be read
    """
    record = fetch_balance(server, balance_id)
    if record is not None:
        claimants = record.get("claimants", [])
        return {
            "balance_id": balance_id,
            "state": "claimable",
            "claimable": True,
            "asset": record.get("asset"),
            "amount": record.get("amount"),
            "sponsor": record.get("sponsor"),
            "last_modified_ledger": record.get("last_modified_ledger"),
            "claimants": claimants,
            "claimants_pretty": describe_claimants(claimants, client, worker),
        }
    out: dict[str, Any] = {
        "balance_id": balance_id,
        "state": "spent_or_missing",
        "claimable": False,
    }
    spent = [t for t in _fetch_balance_transactions(server, balance_id) if t.get("successful")]
    if len(spent) >= 2:
        claim_tx = spent[-1]
        source = claim_tx.get("source_account")
        out["spent_tx"] = claim_tx.get("hash")
        out["spent_by"] = source
        out["spent_at"] = claim_tx.get("created_at")
        if worker and source == worker:
            out["state"] = "claimed_by_worker"
        elif client and source == client:
            out["state"] = "refunded_to_client"
        else:
            out["state"] = "claimed"
    return out


# ---------------------------------------------------------------------------
# Manifest anchor verification (funding tx memo == manifest hash)
# ---------------------------------------------------------------------------
def anchor_check(record: dict[str, Any], expected_hash_hex: str) -> dict[str, Any]:
    """Compare a funding transaction's ``hash`` memo with the manifest hash.

    Pure function so it can be unit-tested with a recorded Horizon payload.
    """
    memo_type = record.get("memo_type")
    memo = record.get("memo")
    expected = (expected_hash_hex or "").lower()
    on_chain_hex = None
    if memo_type == "hash" and memo:
        try:
            raw = base64.b64decode(memo)
            if len(raw) == 32:
                on_chain_hex = raw.hex()
        except Exception:  # noqa: BLE001 - malformed memo is simply "not verified"
            on_chain_hex = None
    verified = bool(record.get("successful")) and on_chain_hex is not None and on_chain_hex == expected
    return {
        "tx_hash": record.get("hash"),
        "successful": bool(record.get("successful")),
        "ledger": record.get("ledger"),
        "created_at": record.get("created_at"),
        "memo_type": memo_type,
        "on_chain_memo_hex": on_chain_hex,
        "expected_manifest_hash_hex": expected,
        "verified": verified,
    }


def fetch_transaction(server: Server, tx_hash: str) -> dict[str, Any] | None:
    """Read a transaction record from Horizon, or ``None`` when unknown."""
    try:
        return server.transactions().transaction(tx_hash).call()
    except NotFoundError:
        return None


def verify_manifest_anchor(
    server: Server, project: Project, tx_hash: str, network: str = "testnet"
) -> dict[str, Any]:
    """Fetch ``tx_hash`` and prove its memo commits to ``project``'s terms."""
    record = fetch_transaction(server, tx_hash)
    if record is None:
        return {
            "tx_hash": tx_hash,
            "verified": False,
            "error": "transaction_not_found",
            "expected_manifest_hash_hex": project.manifest_hash_hex(),
        }
    result = anchor_check(record, project.manifest_hash_hex())
    result["explorer"] = explorer_tx(network, tx_hash)
    return result


# ---------------------------------------------------------------------------
# State file helpers (fund receipts kept next to the manifest)
# ---------------------------------------------------------------------------
def state_path_for(manifest_path: str) -> str:
    return manifest_path + ".state.json"


def load_state(manifest_path: str) -> dict[str, Any]:
    import json
    import os

    path = state_path_for(manifest_path)
    if not os.path.exists(path):
        return {"milestones": {}}
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def save_state(manifest_path: str, state: dict[str, Any]) -> None:
    import json

    with open(state_path_for(manifest_path), "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def fund_project(
    server: Server,
    manifest_path: str,
    project: Project,
    client_keypair: Keypair,
    network: str = "testnet",
    only_milestone: str | None = None,
) -> dict[str, Any]:
    """Fund every unfunded milestone (or a single one) and persist receipts."""
    state = load_state(manifest_path)
    funded = state.setdefault("milestones", {})
    memo = project.manifest_hash()
    results: dict[str, Any] = {}
    for ms in project.milestones:
        if only_milestone and ms.id != only_milestone:
            continue
        if ms.id in funded and funded[ms.id].get("balance_id"):
            results[ms.id] = {"skipped": True, **funded[ms.id]}
            continue
        receipt = create_milestone_balance(
            server=server,
            client_keypair=client_keypair,
            worker_public=project.worker,
            amount=ms.amount,
            deadline_epoch=ms.deadline_epoch(),
            memo_hash=memo,
            network=network,
        )
        receipt.update(
            {
                "amount": ms.amount,
                "deadline": ms.deadline,
                "memo_hash_hex": memo.hex(),
            }
        )
        funded[ms.id] = receipt
        results[ms.id] = receipt
    state["manifest_hash_hex"] = project.manifest_hash_hex()
    state["client"] = project.client
    state["worker"] = project.worker
    state["network"] = network
    save_state(manifest_path, state)
    return results
