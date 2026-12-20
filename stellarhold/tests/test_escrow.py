from stellar_sdk import Account, Keypair, TransactionEnvelope

from stellarhold import escrow
from stellarhold.manifest import Project

CLIENT_KP = Keypair.random()
WORKER_KP = Keypair.random()
DEADLINE = 1798200000  # 2026-12-25T09:20:00Z (example epoch)


class FakeServer:
    """Minimal Horizon stand-in so builders can be tested without a network."""

    def __init__(self, sequence=7, base_fee=100):
        self.sequence = sequence
        self.base_fee = base_fee

    def load_account(self, public_key):
        return Account(public_key, self.sequence)

    def fetch_base_fee(self):
        return self.base_fee


def test_deadline_predicates_are_complementary():
    worker_pred, client_pred = escrow.deadline_predicates(DEADLINE)
    w = worker_pred.to_xdr_object()
    c = client_pred.to_xdr_object()
    # worker: BEFORE_ABSOLUTE_TIME(deadline)
    assert int(w.type) == 4
    assert int(w.abs_before.int64) == DEADLINE
    # client: NOT(BEFORE_ABSOLUTE_TIME(deadline))
    assert int(c.type) == 3
    inner = c.not_predicate
    assert int(inner.type) == 4
    assert int(inner.abs_before.int64) == DEADLINE


def test_build_claimants_assigns_worker_and_client():
    claimants = escrow.build_claimants(CLIENT_KP.public_key, WORKER_KP.public_key, DEADLINE)
    assert [(c.destination, int(c.predicate.to_xdr_object().type)) for c in claimants] == [
        (WORKER_KP.public_key, 4),
        (CLIENT_KP.public_key, 3),
    ]


def test_create_balance_tx_contains_predicates_amount_and_memo():
    project = Project(
        project="Test project",
        client=CLIENT_KP.public_key,
        worker=WORKER_KP.public_key,
        milestones=[
            {
                "id": "M1",
                "title": "Kickoff",
                "amount": "25",
                "deadline": "2026-12-25T09:00:00Z",
            }
        ],
    )
    envelope = escrow.build_create_balance_tx(
        server=FakeServer(),
        source_public=CLIENT_KP.public_key,
        worker_public=WORKER_KP.public_key,
        amount="25",
        deadline_epoch=DEADLINE,
        memo_hash=project.manifest_hash(),
    )
    envelope.sign(CLIENT_KP)
    # round-trips through XDR exactly like a signer/wallet would
    reparsed = TransactionEnvelope.from_xdr(envelope.to_xdr(), escrow.network_passphrase("testnet"))
    tx = reparsed.transaction
    assert tx.memo.memo_hash == project.manifest_hash()
    assert len(tx.operations) == 1
    op = tx.operations[0]
    assert type(op).__name__ == "CreateClaimableBalance"
    assert str(op.amount) == "25"
    assert op.asset.is_native()
    assert len(op.claimants) == 2
    assert op.claimants[0].destination == WORKER_KP.public_key
    assert op.claimants[1].destination == CLIENT_KP.public_key
    assert int(op.claimants[0].predicate.to_xdr_object().type) == 4
    assert int(op.claimants[1].predicate.to_xdr_object().type) == 3
    assert tx.sequence == 8
    # fee is base fee for one operation
    assert int(tx.fee) == 100


def test_build_claim_tx_has_claim_operation():
    envelope = escrow.build_claim_tx(
        server=FakeServer(), claimant_public=WORKER_KP.public_key, balance_id="00" * 36
    )
    envelope.sign(WORKER_KP)
    tx = TransactionEnvelope.from_xdr(envelope.to_xdr(), escrow.network_passphrase("testnet")).transaction
    assert len(tx.operations) == 1
    assert type(tx.operations[0]).__name__ == "ClaimClaimableBalance"
    assert tx.operations[0].balance_id == "00" * 36


def test_extract_balance_id_handles_garbage():
    assert escrow.extract_balance_id("not-xdr") is None
    assert escrow.extract_balance_id("") is None
