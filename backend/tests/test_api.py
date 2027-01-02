import asyncio
import hashlib
import io
import json
import re
import urllib.error
import urllib.request
from urllib.parse import parse_qs

import pytest

import server
from conftest import ADMIN, reg_payload

pytestmark = pytest.mark.asyncio


# ---------- public config ----------
async def test_config_reflects_env(client):
    r = (await client.get("/api/config")).json()
    assert r["base_fee"] == 1000 and r["kva_fee"] == 600
    assert r["upi_id"] == "test@upi" and r["upi_payee_name"] == "Test Payee"
    for key in ("whatsapp_number", "contact_email", "event_dates", "event_venue", "fee_label"):
        assert r[key]


async def test_health(client):
    assert (await client.get("/api/health")).json() == {"ok": True}


# ---------- registration ----------
async def test_register_ok_and_email_sent(client, sent_emails):
    r = await client.post("/api/registrations", json=reg_payload(1))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["fee_due"] == 1000 and body["amount_due"] == 1000
    assert "pay_amount" not in body
    assert body["payment_status"] == "unpaid"
    await asyncio.sleep(0.05)
    assert len(sent_emails) == 1 and sent_emails[0]["to"] == "delegate1@example.com"
    assert "Registration received" in sent_emails[0]["subject"]
    assert "paise" not in sent_emails[0]["text"].lower()


async def test_terms_required(client):
    r = await client.post("/api/registrations", json=reg_payload(1, agreed_to_terms=False))
    assert r.status_code == 400


async def test_previous_mun_experience_required_with_na_option(client):
    missing = reg_payload(1)
    missing.pop("previous_mun_experience")
    assert (await client.post("/api/registrations", json=missing)).status_code == 422
    for blank in ("", "   ", "a"):
        r = await client.post("/api/registrations", json=reg_payload(1, previous_mun_experience=blank))
        assert r.status_code == 422, repr(blank)

    na = await client.post("/api/registrations", json=reg_payload(1, previous_mun_experience="  NA  "))
    assert na.status_code == 200 and na.json()["previous_mun_experience"] == "NA"
    exp = await client.post("/api/registrations", json=reg_payload(
        2, previous_mun_experience="  KVAMUN 2026 delegate, school MUN OC  ",
    ))
    assert exp.status_code == 200
    assert exp.json()["previous_mun_experience"] == "KVAMUN 2026 delegate, school MUN OC"


async def test_legacy_registration_without_experience_field_still_loads(client):
    await server.db.registrations.insert_one({
        "id": "KV27-LEGACY",
        "full_name": "Old Delegate",
        "email": "old@example.com",
        "phone": "90000000999",
        "guardian_name": "Guardian",
        "guardian_phone": "9111111111",
        "institution": "Test School",
        "committee_preference": "Lok Sabha",
        "portfolio_preference": "Rahul Gandhi",
        "portfolio_preference_alt": "Amit Shah",
        "created_at": "2026-12-01T10:00:00+00:00",
    })
    listed = await client.get("/api/registrations", headers=ADMIN)
    assert listed.status_code == 200
    row = next(r for r in listed.json() if r["id"] == "KV27-LEGACY")
    assert row["previous_mun_experience"] is None
    status = await client.post("/api/status/lookup", json={
        "email": "old@example.com", "registration_id": "KV27-LEGACY",
    })
    assert status.status_code == 200
    assert status.json()["previous_mun_experience"] is None


async def test_duplicate_email_or_phone_rejected(client):
    assert (await client.post("/api/registrations", json=reg_payload(1))).status_code == 200
    same_email = reg_payload(2, email="DELEGATE1@example.com")
    assert (await client.post("/api/registrations", json=same_email)).status_code == 409
    same_phone = reg_payload(3, phone="9000000001")
    assert (await client.post("/api/registrations", json=same_phone)).status_code == 409


async def test_unknown_committee_rejected(client):
    r = await client.post("/api/registrations", json=reg_payload(1, committee_preference="Made Up Committee"))
    assert r.status_code == 400


async def test_backup_committee_rules(client):
    r = await client.post("/api/registrations", json=reg_payload(1, committee_preference_2="IPL Auction"))
    assert r.status_code == 400  # backup portfolio missing
    r = await client.post("/api/registrations", json=reg_payload(
        2, committee_preference_2="Lok Sabha", portfolio_preference_2="Amit Shah"))
    assert r.status_code == 400  # same as first committee


async def test_same_whole_rupee_fee_for_all_registrations(client):
    bodies = [(await client.post("/api/registrations", json=reg_payload(n))).json() for n in range(1, 6)]
    assert all(b["fee_due"] == 1000 and b["amount_due"] == 1000 for b in bodies)
    assert all("pay_amount" not in b for b in bodies)


async def test_registration_ids_are_short_and_random(client):
    first = (await client.post("/api/registrations", json=reg_payload(1))).json()
    second = (await client.post("/api/registrations", json=reg_payload(2))).json()
    assert re.fullmatch(r"KV27-[A-HJ-NP-Z2-9]{6}", first["id"]), first["id"]
    assert len(first["id"]) == 11
    assert first["id"] != second["id"]


async def test_fee_phase_admin_switches_fees_without_changing_prior_registrations(client):
    first = (await client.post("/api/registrations", json=reg_payload(1))).json()
    assert first["fee_due"] == 1000 and first["fee_phase"] == "Early Bird"

    phase = (await client.get("/api/admin/fee-phase", headers=ADMIN)).json()
    assert phase["is_custom"] is False
    assert phase["fee_label"] == "Early Bird" and phase["base_fee"] == 1000 and phase["kva_fee"] == 600
    assert phase["defaults"] == {"fee_label": "Early Bird", "base_fee": 1000, "kva_fee": 600}

    saved = (await client.put("/api/admin/fee-phase", headers=ADMIN, json={
        "fee_label": "  Regular Phase  ", "base_fee": 1500, "kva_fee": 900,
    })).json()
    assert saved["is_custom"] is True and saved["fee_label"] == "Regular Phase"
    assert saved["base_fee"] == 1500 and saved["kva_fee"] == 900

    cfg = (await client.get("/api/config")).json()
    assert cfg["fee_label"] == "Regular Phase" and cfg["base_fee"] == 1500 and cfg["kva_fee"] == 900

    # The old registration keeps the fee and phase it registered under.
    old_status = (await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": first["id"],
    })).json()
    assert old_status["fee_due"] == 1000 and old_status["amount_due"] == 1000
    assert old_status["fee_phase"] == "Early Bird"
    listed = (await client.get("/api/registrations", headers=ADMIN)).json()
    old_listed = next(r for r in listed if r["id"] == first["id"])
    assert old_listed["fee_due"] == 1000 and old_listed["amount_due"] == 1000
    assert old_listed["fee_phase"] == "Early Bird"

    second = (await client.post("/api/registrations", json=reg_payload(2))).json()
    assert second["fee_due"] == 1500 and second["amount_due"] == 1500
    assert second["fee_phase"] == "Regular Phase"
    kva = (await client.post("/api/registrations", json=reg_payload(
        3, is_kva=True, kva_access="KVA-SECRET",
    ))).json()
    assert kva["fee_due"] == 900 and kva["fee_phase"] == "Regular Phase"

    v = (await client.get("/api/discount-codes/validate", params={"code": "kva100"})).json()
    assert v["valid"] and v["fee_due"] == 1400
    discounted = (await client.post("/api/registrations", json=reg_payload(
        4, discount_code="kva100",
    ))).json()
    assert discounted["fee_due"] == 1400 and discounted["discount_applied"] == 100

    reset = (await client.delete("/api/admin/fee-phase", headers=ADMIN)).json()
    assert reset["is_custom"] is False and reset["fee_label"] == "Early Bird"
    assert reset["base_fee"] == 1000 and reset["kva_fee"] == 600
    cfg = (await client.get("/api/config")).json()
    assert cfg["fee_label"] == "Early Bird" and cfg["base_fee"] == 1000 and cfg["kva_fee"] == 600

    # Existing registrations still keep their snapshot after resetting the phase.
    new_status = (await client.post("/api/status/lookup", json={
        "email": "delegate2@example.com", "registration_id": second["id"],
    })).json()
    assert new_status["fee_due"] == 1500 and new_status["fee_phase"] == "Regular Phase"


async def test_fee_phase_admin_requires_key_and_valid_values(client):
    payload = {"fee_label": "Regular", "base_fee": 1500, "kva_fee": 900}
    assert (await client.put("/api/admin/fee-phase", json=payload)).status_code == 403
    assert (await client.delete("/api/admin/fee-phase")).status_code == 403
    for bad in (
        {"fee_label": "   ", "base_fee": 1500, "kva_fee": 900},
        {"fee_label": "Regular", "base_fee": -1, "kva_fee": 900},
        {"fee_label": "Regular", "base_fee": 1500, "kva_fee": "abc"},
    ):
        assert (await client.put("/api/admin/fee-phase", headers=ADMIN, json=bad)).status_code == 422


async def test_status_lookup_returns_whole_fee(client):
    first = (await client.post("/api/registrations", json=reg_payload(1))).json()
    status = (await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": first["id"],
    })).json()
    assert status["fee_due"] == 1000 and status["amount_due"] == 1000
    assert "pay_amount" not in status


async def test_waitlist_only_after_single_slot_is_allotted(client):
    a = (await client.post("/api/registrations", json=reg_payload(1))).json()
    b = (await client.post("/api/registrations", json=reg_payload(2))).json()
    assert a["waitlist"] is False and b["waitlist"] is False

    await client.post(f"/api/admin/payments/{a['id']}/verify", json={}, headers=ADMIN)
    allot = await client.post(
        f"/api/admin/allotment/{a['id']}",
        json={"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"},
        headers=ADMIN,
    )
    assert allot.status_code == 200
    c = (await client.post("/api/registrations", json=reg_payload(3))).json()
    assert c["waitlist"] is True


# ---------- KVA + discount ----------
async def test_kva_requires_valid_code(client):
    bad = await client.post("/api/registrations", json=reg_payload(1, is_kva=True, kva_access="nope"))
    assert bad.status_code == 403
    missing = await client.post("/api/registrations", json=reg_payload(1, is_kva=True))
    assert missing.status_code == 403
    ok = await client.post("/api/registrations", json=reg_payload(1, is_kva=True, kva_access="KVA-SECRET"))
    assert ok.status_code == 200 and ok.json()["fee_due"] == 600


async def test_kva_code_unset_never_matches(client, monkeypatch):
    monkeypatch.setattr(server, "KVA_ACCESS_CODE", "")
    r = await client.post("/api/registrations", json=reg_payload(1, is_kva=True, kva_access=""))
    assert r.status_code == 403
    assert (await client.get("/api/kva/verify", params={"code": "xx"})).json() == {"valid": False}


async def test_kva_verify(client):
    assert (await client.get("/api/kva/verify", params={"code": "kva-secret"})).json() == {"valid": True}
    assert (await client.get("/api/kva/verify", params={"code": "wrong"})).json() == {"valid": False}


async def test_discount_code_applies(client):
    v = (await client.get("/api/discount-codes/validate", params={"code": "kva100"})).json()
    assert v["valid"] and v["fee_due"] == 900
    r = await client.post("/api/registrations", json=reg_payload(1, discount_code="kva100"))
    assert r.json()["fee_due"] == 900 and r.json()["discount_applied"] == 100
    bad = await client.post("/api/registrations", json=reg_payload(2, discount_code="NOPE123"))
    assert bad.status_code == 400


# ---------- payment flow ----------
SCREENSHOT_URL = "https://res.cloudinary.com/demo/image/upload/v1234/kvamun/payments/test.png"
SCREENSHOT_URL_2 = "https://res.cloudinary.com/demo/image/upload/v1234/kvamun/payments/test-2.png"
SCREENSHOT_URL_3 = "https://res.cloudinary.com/demo/image/upload/v1234/kvamun/payments/test-3.png"


def payment_payload(**over):
    body = {"screenshot_url": SCREENSHOT_URL}
    body.update(over)
    return body


async def _register(client, n=1, **over):
    return (await client.post("/api/registrations", json=reg_payload(n, **over))).json()


async def test_payment_submit_verify_allot_flow(client, sent_emails):
    reg = await _register(client)
    rid = reg["id"]
    assert (await client.post(f"/api/registrations/{rid}/payment", json={})).status_code == 422
    r = await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())
    assert r.status_code == 200
    assert r.json()["screenshot_url"] == SCREENSHOT_URL

    # cannot allot before verification
    allot = {"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"}
    assert (await client.post(f"/api/admin/allotment/{rid}", json=allot, headers=ADMIN)).status_code == 400

    assert (await client.post(f"/api/admin/payments/{rid}/verify", json={}, headers=ADMIN)).status_code == 200
    assert (await client.post(f"/api/admin/payments/{rid}/verify", json={}, headers=ADMIN)).status_code == 400
    a = await client.post(f"/api/admin/allotment/{rid}", json=allot, headers=ADMIN)
    assert a.status_code == 200 and a.json()["fully_registered"] is True

    await asyncio.sleep(0.05)
    subjects = [m["subject"] for m in sent_emails]
    assert any("Registration received" in s for s in subjects)
    assert any("Registration confirmed" in s for s in subjects)

    status = await client.post("/api/status/lookup", json={"email": "delegate1@example.com", "registration_id": rid})
    assert status.status_code == 200
    body = status.json()
    assert body["fully_registered"] and body["allotted_portfolio"] == "Rahul Gandhi"
    assert body["payment_screenshot_url"] == SCREENSHOT_URL and body["utr"] is None


async def test_admin_can_record_manual_screenshot_and_marks_payment_verified(client, sent_emails):
    reg = await _register(client)
    rid = reg["id"]

    status = (await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": rid,
    })).json()
    assert status["payment_status"] == "unpaid" and status["utr"] is None

    assert (await client.post(f"/api/admin/payments/{rid}/record-screenshot", json=payment_payload())).status_code == 403
    assert (await client.post(
        f"/api/admin/payments/{rid}/record-screenshot", json={"screenshot_url": "bad"}, headers=ADMIN
    )).status_code == 422

    # Existing legacy UTR data must survive a manual screenshot entry.
    await server.db.registrations.update_one({"id": rid}, {"$set": {"utr": "888888888888"}})
    before = len(sent_emails)
    recorded = await client.post(
        f"/api/admin/payments/{rid}/record-screenshot", json=payment_payload(), headers=ADMIN
    )
    assert recorded.status_code == 200
    await asyncio.sleep(0.05)
    assert len(sent_emails) == before  # only the two automatic emails exist; manual verification sends none

    status = (await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": rid,
    })).json()
    assert status["payment_status"] == "verified" and status["payment_screenshot_url"] == SCREENSHOT_URL
    assert status["utr"] == "888888888888"
    assert status["reject_reason"] is None and status["verified_at"] and status["payment_submitted_at"]
    assert status["fully_registered"] is False  # verified, but no portfolio allotted yet

    listed = (await client.get("/api/admin/payments", headers=ADMIN)).json()
    row = next(r for r in listed if r["id"] == rid)
    assert row["payment_status"] == "verified" and row["payment_screenshot_url"] == SCREENSHOT_URL
    assert row["utr"] == "888888888888"

    # A verified registration can no longer be edited or resubmitted from the status page flow.
    assert (await client.post(
        f"/api/admin/payments/{rid}/record-screenshot", json=payment_payload(), headers=ADMIN
    )).status_code == 400
    assert (await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())).status_code == 400


async def test_admin_manual_screenshot_can_recover_rejected_payment_and_allow_allotment(client):
    reg = await _register(client)
    rid = reg["id"]
    await client.post(f"/api/registrations/{rid}/payment", json=payment_payload(screenshot_url=SCREENSHOT_URL))
    await client.post(f"/api/admin/payments/{rid}/reject", json={"reason": "Screenshot unclear"}, headers=ADMIN)

    recorded = await client.post(
        f"/api/admin/payments/{rid}/record-screenshot",
        json=payment_payload(screenshot_url=SCREENSHOT_URL_2),
        headers=ADMIN,
    )
    assert recorded.status_code == 200
    status = (await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": rid,
    })).json()
    assert status["payment_status"] == "verified" and status["payment_screenshot_url"] == SCREENSHOT_URL_2
    assert status["reject_reason"] is None

    allot = await client.post(
        f"/api/admin/allotment/{rid}",
        json={"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"},
        headers=ADMIN,
    )
    assert allot.status_code == 200 and allot.json()["fully_registered"] is True


async def test_payment_screenshot_is_required_and_validated(client):
    reg = await _register(client)
    bad_payloads = [
        {},
        {"screenshot_url": None},
        {"screenshot_url": ""},
        {"screenshot_url": "   "},
        {"screenshot_url": "data:image/png;base64,AAAA"},
        {"screenshot_url": "http://res.cloudinary.com/x/y.png"},
        {"screenshot_url": "https://example.com/x/y.png"},
        {"screenshot_url": "https://res.cloudinary.com.evil.example/x/y.png"},
        {"screenshot_url": "javascript:alert(1)"},
        {"screenshot_url": "ftp://x/y.png"},
    ]
    for bad in bad_payloads:
        r = await client.post(f"/api/registrations/{reg['id']}/payment", json=bad)
        assert r.status_code == 422, bad


async def test_existing_utr_preserved_when_delegate_submits_screenshot(client):
    reg = await _register(client)
    rid = reg["id"]
    await server.db.registrations.update_one({"id": rid}, {"$set": {"utr": "123456789012"}})
    r = await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())
    assert r.status_code == 200
    status = (await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": rid,
    })).json()
    assert status["utr"] == "123456789012" and status["payment_screenshot_url"] == SCREENSHOT_URL


async def test_reject_frees_allotment_and_allows_resubmit_without_email(client, sent_emails):
    reg = await _register(client)
    rid = reg["id"]
    await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())
    await client.post(f"/api/admin/payments/{rid}/verify", json={}, headers=ADMIN)
    await client.post(f"/api/admin/allotment/{rid}", json={"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"}, headers=ADMIN)
    await asyncio.sleep(0.05)
    before = len(sent_emails)
    assert before == 2
    r = await client.post(f"/api/admin/payments/{rid}/reject", json={"reason": "Screenshot unclear"}, headers=ADMIN)
    assert r.status_code == 200
    await asyncio.sleep(0.05)
    assert len(sent_emails) == before
    assert not any("could not be verified" in m["subject"].lower() for m in sent_emails)
    s = (await client.post("/api/status/lookup", json={"email": "delegate1@example.com", "registration_id": rid})).json()
    assert s["allotment_status"] == "none" and s["payment_status"] == "rejected"
    assert s["reject_reason"] == "Screenshot unclear"
    again = await client.post(
        f"/api/registrations/{rid}/payment", json=payment_payload(screenshot_url=SCREENSHOT_URL_2)
    )
    assert again.status_code == 200
    s = (await client.post("/api/status/lookup", json={"email": "delegate1@example.com", "registration_id": rid})).json()
    assert s["payment_status"] == "pending_verification" and s["reject_reason"] is None
    assert s["payment_screenshot_url"] == SCREENSHOT_URL_2


async def test_cloudinary_public_id_extraction_and_signed_destroy(monkeypatch):
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "demo")
    monkeypatch.setenv("CLOUDINARY_API_KEY", "key123")
    monkeypatch.setenv("CLOUDINARY_API_SECRET", "secret456")

    assert server._cloudinary_public_id(SCREENSHOT_URL, "demo") == "kvamun/payments/test"
    assert server._cloudinary_public_id(
        "https://res.cloudinary.com/demo/image/upload/c_fill,w_100/v1234/folder/my%20shot.jpg",
        "demo",
    ) == "folder/my shot"
    assert server._cloudinary_public_id(
        "https://res.cloudinary.com/other/image/upload/v1234/test.png", "demo"
    ) is None
    assert server._cloudinary_public_id(
        "https://res.cloudinary.com/demo/image/upload/test.png", "demo"
    ) is None

    captured = {}

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return b'{"result":"ok"}'

    def fake_urlopen(request, timeout=0):
        captured["url"] = request.full_url
        captured["method"] = request.get_method()
        captured["body"] = request.data.decode("utf-8")
        return FakeResponse()

    monkeypatch.setattr(server.urllib.request, "urlopen", fake_urlopen)
    assert server._destroy_cloudinary_asset(SCREENSHOT_URL) is True
    assert captured["url"] == "https://api.cloudinary.com/v1_1/demo/image/destroy"
    assert captured["method"] == "POST"
    params = parse_qs(captured["body"])
    assert params["public_id"] == ["kvamun/payments/test"]
    assert params["api_key"] == ["key123"]
    timestamp = params["timestamp"][0]
    expected = hashlib.sha1(
        f"public_id=kvamun/payments/test&timestamp={timestamp}secret456".encode("utf-8")
    ).hexdigest()
    assert params["signature"] == [expected]
    assert "secret456" not in captured["body"]


async def test_cloudinary_cleanup_runs_on_resubmit_replace_and_delete(client, monkeypatch):
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "demo")
    monkeypatch.setenv("CLOUDINARY_API_KEY", "key123")
    monkeypatch.setenv("CLOUDINARY_API_SECRET", "secret456")
    destroyed = []

    def fake_destroy(url):
        destroyed.append(url)
        return True

    monkeypatch.setattr(server, "_destroy_cloudinary_asset", fake_destroy)
    reg = await _register(client)
    rid = reg["id"]

    await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())
    await asyncio.sleep(0.05)
    assert destroyed == []

    # Submitting the same URL again must not delete the active screenshot.
    await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())
    await asyncio.sleep(0.05)
    assert destroyed == []

    # Resubmitting after rejection replaces the proof and deletes the old image.
    await client.post(f"/api/admin/payments/{rid}/reject", json={"reason": "Unclear"}, headers=ADMIN)
    await client.post(
        f"/api/registrations/{rid}/payment", json=payment_payload(screenshot_url=SCREENSHOT_URL_2)
    )
    await asyncio.sleep(0.05)
    assert destroyed == [SCREENSHOT_URL]

    # Admin manual screenshot replacement deletes the previous image.
    recorded = await client.post(
        f"/api/admin/payments/{rid}/record-screenshot",
        json=payment_payload(screenshot_url=SCREENSHOT_URL_3),
        headers=ADMIN,
    )
    assert recorded.status_code == 200
    await asyncio.sleep(0.05)
    assert destroyed == [SCREENSHOT_URL, SCREENSHOT_URL_2]

    # Deleting the registration deletes its current screenshot.
    assert (await client.delete(f"/api/registrations/{rid}", headers=ADMIN)).status_code == 200
    await asyncio.sleep(0.05)
    assert destroyed == [SCREENSHOT_URL, SCREENSHOT_URL_2, SCREENSHOT_URL_3]


async def test_cloudinary_cleanup_failure_does_not_block_registration_delete(client, monkeypatch):
    def failing_destroy(url):
        raise RuntimeError("Cloudinary unavailable")

    monkeypatch.setattr(server, "_destroy_cloudinary_asset", failing_destroy)
    reg = await _register(client)
    rid = reg["id"]
    await client.post(f"/api/registrations/{rid}/payment", json=payment_payload())
    deleted = await client.delete(f"/api/registrations/{rid}", headers=ADMIN)
    assert deleted.status_code == 200
    status = await client.post("/api/status/lookup", json={
        "email": "delegate1@example.com", "registration_id": rid,
    })
    assert status.status_code == 404


# ---------- allotment capacity ----------
async def test_single_slot_cannot_be_double_allotted(client):
    a, b = await _register(client, 1), await _register(client, 2)
    for r in (a, b):
        await client.post(f"/api/admin/payments/{r['id']}/verify", json={}, headers=ADMIN)
    allot = {"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"}
    assert (await client.post(f"/api/admin/allotment/{a['id']}", json=allot, headers=ADMIN)).status_code == 200
    second = await client.post(f"/api/admin/allotment/{b['id']}", json=allot, headers=ADMIN)
    assert second.status_code == 400 and "No slots" in second.json()["detail"]


async def test_multi_slot_portfolio_fills_then_blocks(client):
    ids = []
    for n in range(1, 12):
        r = await _register(client, n, committee_preference="International Press",
                            portfolio_preference="Videography", portfolio_preference_alt="Photography")
        await client.post(f"/api/admin/payments/{r['id']}/verify", json={}, headers=ADMIN)
        ids.append(r["id"])
    allot = {"committee": "International Press", "portfolio": "Videography"}  # 10 slots
    codes = [(await client.post(f"/api/admin/allotment/{i}", json=allot, headers=ADMIN)).status_code for i in ids]
    assert codes[:10] == [200] * 10 and codes[10] == 400


async def test_revoke_frees_slot(client):
    a, b = await _register(client, 1), await _register(client, 2)
    for r in (a, b):
        await client.post(f"/api/admin/payments/{r['id']}/verify", json={}, headers=ADMIN)
    allot = {"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"}
    await client.post(f"/api/admin/allotment/{a['id']}", json=allot, headers=ADMIN)
    assert (await client.delete(f"/api/admin/allotment/{a['id']}", headers=ADMIN)).status_code == 200
    assert (await client.post(f"/api/admin/allotment/{b['id']}", json=allot, headers=ADMIN)).status_code == 200


# ---------- admin security ----------
ADMIN_GETS = ["/api/registrations", "/api/campus-ambassadors", "/api/admin/payments", "/api/admin/portfolios",
              "/api/admin/allotment/stats", "/api/admin/allotment/queue", "/api/admin/email-log",
              "/api/admin/registrations.csv", "/api/admin/registrations.xlsx", "/api/admin/discount-codes",
              "/api/admin/fee-phase"]


@pytest.mark.parametrize("path", ADMIN_GETS)
async def test_admin_endpoints_need_key(client, path):
    assert (await client.get(path)).status_code == 403
    assert (await client.get(path, headers={"x-admin-key": "wrong"})).status_code == 403
    assert (await client.get(path, headers=ADMIN)).status_code == 200


async def test_admin_disabled_when_key_unset(client, monkeypatch):
    monkeypatch.setattr(server, "ADMIN_KEY", "")
    assert (await client.get("/api/registrations", headers={"x-admin-key": ""})).status_code == 403


async def test_removed_endpoints_are_gone(client):
    assert (await client.get("/api/fee")).status_code == 404
    assert (await client.get("/api/payment-info")).status_code == 404
    assert (await client.get("/api/payments/status/abc")).status_code == 404
    assert (await client.post("/api/admin/email/remind-unpaid", headers=ADMIN)).status_code == 404


# ---------- status lookup ----------
async def test_status_lookup_needs_matching_email_and_is_rate_limited(client):
    reg = await _register(client)
    wrong = await client.post("/api/status/lookup", json={"email": "other@example.com", "registration_id": reg["id"]})
    assert wrong.status_code == 404
    codes = [(await client.post("/api/status/lookup", json={"email": "x@example.com", "registration_id": "nope"})).status_code
             for _ in range(12)]
    assert 429 in codes


# ---------- portfolios admin + public matrix ----------
async def test_portfolio_crud_reflects_in_matrix_and_form_validation(client):
    r = await client.post("/api/admin/portfolios", headers=ADMIN, json={"committee": "New Committee", "group": "G", "name": "Alpha", "slots": 2})
    assert r.status_code == 200
    dup = await client.post("/api/admin/portfolios", headers=ADMIN, json={"committee": "New Committee", "group": "G", "name": "Alpha"})
    assert dup.status_code == 409
    matrix = (await client.get("/api/portfolio-matrix")).json()
    assert "New Committee" in [c["name"] for c in matrix["committees"]]
    reg = await client.post("/api/registrations", json=reg_payload(1, committee_preference="New Committee", portfolio_preference="Alpha", portfolio_preference_alt="Alpha"))
    assert reg.status_code == 200  # newly added committees are accepted immediately
    assert (await client.delete(f"/api/admin/portfolios/{r.json()['id']}", headers=ADMIN)).status_code == 200


async def test_admin_portfolio_status_mirrors_matrix(client):
    async def rahul_gandhi():
        rows = (await client.get("/api/admin/portfolios", headers=ADMIN)).json()
        return next(p for p in rows if p["committee"] == "Lok Sabha" and p["name"] == "Rahul Gandhi")

    before = await rahul_gandhi()
    assert before["status"] == "available" and before["stored_status"] == "available"

    reg = await _register(client, 1)
    pref_only = await rahul_gandhi()
    assert pref_only["status"] == "available"

    await client.post(f"/api/admin/payments/{reg['id']}/verify", json={}, headers=ADMIN)
    verified_only = await rahul_gandhi()
    assert verified_only["status"] == "available"

    await client.post(
        f"/api/admin/allotment/{reg['id']}",
        json={"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"},
        headers=ADMIN,
    )
    after = await rahul_gandhi()
    assert after["status"] == "allotted" and after["stored_status"] == "available"

    # The manual admin status remains editable without losing the computed view.
    updated = await client.put(
        f"/api/admin/portfolios/{after['id']}", json={"status": "reserved"}, headers=ADMIN
    )
    assert updated.status_code == 200
    reserved = await rahul_gandhi()
    assert reserved["status"] == "reserved" and reserved["stored_status"] == "reserved"


async def test_preference_demand_never_marks_portfolio_allotted(client):
    async def rahul_gandhi():
        rows = (await client.get("/api/admin/portfolios", headers=ADMIN)).json()
        return next(p for p in rows if p["committee"] == "Lok Sabha" and p["name"] == "Rahul Gandhi")

    async def matrix_item(committee, name):
        matrix = (await client.get("/api/portfolio-matrix")).json()
        group = next(c for c in matrix["committees"] if c["name"] == committee)
        return next(i for g in group["groups"] for i in g["items"] if i["name"] == name)

    first = await _register(client, 1)
    second = await _register(client, 2)
    assert second["waitlist"] is False
    before = await rahul_gandhi()
    assert before["status"] == "available" and before["stored_status"] == "available"
    item = await matrix_item("Lok Sabha", "Rahul Gandhi")
    assert item["available"] is True and item["taken"] is False

    # Multi-slot capacity is also unaffected by preference demand.
    await _register(client, 3, committee_preference="International Press",
                    portfolio_preference="Photography", portfolio_preference_alt="Journalism")
    photo = await matrix_item("International Press", "Photography")
    assert photo["available"] is True and photo["remaining"] == photo["slots"] and photo["taken"] == 0

    # Only an actual allotment closes the portfolio.
    await client.post(f"/api/admin/payments/{first['id']}/verify", json={}, headers=ADMIN)
    allotted = await client.post(
        f"/api/admin/allotment/{first['id']}",
        json={"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"},
        headers=ADMIN,
    )
    assert allotted.status_code == 200
    final = await rahul_gandhi()
    assert final["status"] == "allotted"
    closed = await matrix_item("Lok Sabha", "Rahul Gandhi")
    assert closed["available"] is False and closed["taken"] is True and closed["status"] == "allotted"


async def test_bulk_csv_import(client):
    csv_text = "committee,group,name,slots,active\nTest C,Grp,One,1,true\nTest C,Grp,Two,3,true\nTest C,Grp,,1,true\n"
    r = await client.post("/api/admin/portfolios/bulk", headers={**ADMIN, "content-type": "text/csv"}, content=csv_text)
    body = r.json()
    assert body["added"] == 2 and len(body["errors"]) == 1


# ---------- discount-code admin ----------
async def test_discount_code_admin_crud_and_no_reseed(client):
    assert (await client.post("/api/admin/discount-codes", headers=ADMIN, json={"code": "newcode", "discount_amount": 250})).status_code == 200
    assert (await client.get("/api/discount-codes/validate", params={"code": "NEWCODE"})).json()["fee_due"] == 750
    assert (await client.delete("/api/admin/discount-codes/KVA100", headers=ADMIN)).status_code == 200
    await server.seed_discount_codes()  # simulates a server restart
    assert (await client.get("/api/discount-codes/validate", params={"code": "KVA100"})).json()["valid"] is False


# ---------- campus ambassadors ----------
async def test_campus_ambassador_flow(client):
    body = {"full_name": "Amb One", "grade": "11", "school": "Test School", "phone": "9222222222",
            "email": "amb@example.com", "experience": "none", "why_join": "keen"}
    assert (await client.post("/api/campus-ambassadors", json=body)).status_code == 200
    assert (await client.post("/api/campus-ambassadors", json=body)).status_code == 409
    listed = (await client.get("/api/campus-ambassadors", headers=ADMIN)).json()
    assert len(listed) == 1


# ---------- exports + email admin ----------
async def test_csv_export(client):
    await _register(client)
    r = await client.get("/api/admin/registrations.csv", headers=ADMIN)
    assert r.status_code == 200 and "delegate1@example.com" in r.text and r.text.startswith("id,created_at")
    assert "pay_amount" not in r.text.splitlines()[0]


async def test_excel_export_contains_registrations_allotments_and_cas(client):
    from openpyxl import load_workbook

    first = await _register(client, 1)
    second = await _register(client, 2)
    await client.post(f"/api/admin/payments/{first['id']}/verify", json={}, headers=ADMIN)
    allot = {"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"}
    await client.post(f"/api/admin/allotment/{first['id']}", json=allot, headers=ADMIN)
    ca = await client.post("/api/campus-ambassadors", json={
        "full_name": "Amb One", "grade": "11", "school": "Test School", "phone": "9222222222",
        "email": "amb@example.com", "experience": "none", "why_join": "keen",
    })
    assert ca.status_code == 200

    r = await client.get("/api/admin/registrations.xlsx", headers=ADMIN)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert r.content[:2] == b"PK"
    wb = load_workbook(io.BytesIO(r.content), read_only=True)
    assert wb.sheetnames == ["Summary", "Registrations", "Allotments & Attendance", "Campus Ambassadors"]

    reg_rows = list(wb["Registrations"].iter_rows(values_only=True))
    assert reg_rows[0][0] == "Reg ID" and len(reg_rows) == 3
    assert "Pay Amount" not in reg_rows[0]
    assert reg_rows[0][-1] == "Registration Phase"
    emails = {row[3] for row in reg_rows[1:]}
    assert emails == {"delegate1@example.com", "delegate2@example.com"}

    allot_rows = list(wb["Allotments & Attendance"].iter_rows(values_only=True))
    assert allot_rows[0][-2:] == ("Present (Y/N)", "Remarks")
    assert len(allot_rows) == 2
    assert allot_rows[1][2] == "Delegate 1" and allot_rows[1][7] == "Lok Sabha"
    assert allot_rows[1][8] == "Rahul Gandhi" and allot_rows[1][-2:] == (None, None)

    ca_rows = list(wb["Campus Ambassadors"].iter_rows(values_only=True))
    assert len(ca_rows) == 2 and ca_rows[1][3] == "Amb One"

    summary_rows = list(wb["Summary"].iter_rows(values_only=True))
    summary = {row[0]: row[1] for row in summary_rows if row and row[0]}
    assert summary["Total registrations"] == 2
    assert summary["Payment verified"] == 1
    assert summary["Allotted"] == 1
    assert summary["Campus ambassador applications"] == 1
    assert summary["Fully registered (verified + allotted)"] == 1


async def test_email_test_and_log(client):
    r = await client.post("/api/admin/email/test", headers=ADMIN, json={"to": "me@example.com"})
    assert r.json()["status"] == "sent"
    log = (await client.get("/api/admin/email-log", headers=ADMIN)).json()["logs"]
    assert log and log[0]["status"] == "sent"


async def test_email_daily_limit_blocks_sends(client, monkeypatch, sent_emails):
    monkeypatch.setattr(server, "EMAIL_DAILY_LIMIT", 1)
    await _register(client, 1)
    await asyncio.sleep(0.05)
    await _register(client, 2)
    await asyncio.sleep(0.05)
    assert len(sent_emails) == 1
    skipped = (await client.get("/api/admin/email-log", headers=ADMIN, params={"status": "skipped_limit"})).json()["logs"]
    assert len(skipped) == 1


async def test_email_failure_never_breaks_registration(client, monkeypatch):
    monkeypatch.setattr(server, "_smtp_send", lambda *a, **k: {"success": False, "error": "boom", "message_id": None, "response": None})
    real_sleep = asyncio.sleep
    monkeypatch.setattr(server.asyncio, "sleep", lambda *_: real_sleep(0))  # skip the 3s retry delay
    r = await client.post("/api/registrations", json=reg_payload(1))
    assert r.status_code == 200
    await asyncio.sleep(0.05)
    failed = (await client.get("/api/admin/email-log", headers=ADMIN, params={"status": "failed"})).json()["logs"]
    assert failed and failed[0]["error"] == "boom"


async def test_smtp_send_runs_off_the_event_loop(client, monkeypatch):
    """Regression: blocking smtplib calls used to freeze the whole server."""
    import threading
    seen = {}

    def spy(*a, **k):
        seen["thread"] = threading.current_thread()
        return {"success": True, "error": None, "message_id": "<x>", "response": "ok"}

    monkeypatch.setattr(server, "_smtp_send", spy)
    await client.post("/api/registrations", json=reg_payload(1))
    await asyncio.sleep(0.1)
    assert seen["thread"] is not threading.main_thread()


async def test_email_templates_match_designs_and_registration_form_wording():
    ctx = {
        "site_url": "https://www.kvamun.com",
        "name": "Test Delegate",
        "reg_id": "TEST-000",
        "committee_preference": "United Nations Security Council",
        "portfolio_preference": "India",
        "portfolio_preference_alt": "France",
        "committee_preference_2": "Lok Sabha",
        "portfolio_preference_2": "Rahul Gandhi",
        "event_dates": "17th-18th April 2027 (Tentative)",
        "venue": "Kaanger Valley Academy, Raipur",
    }
    subject, received_html, received_text = server.render_email("registration_received", **ctx)
    assert subject == "KVAMUN 2027 \u2014 Registration received"
    for text in (
        "KVAMUN", "2027", "Kaanger Valley Academy Model United Nations",
        "Registration received", "Test, we\u2019ve got your registration!",
        "Thank you for registering. Please check the preferences below.",
        "\u2713 Registered", "Allotment",
        "Your preferences", "ID: TEST-000",
        "Committee preference 1", "Committee preference 2",
        "Portfolio preference 1", "Portfolio preference 2", "Portfolio preference",
        "A <strong", "portfolio</strong> is the country, person or role you represent.",
        "What to do now", "Check your preferences", "Keep your registration ID", "Watch your inbox",
        "Dates (tentative)", "17\u201318 April 2027", "Kaanger Valley Academy, Raipur",
        "Need help? Just reply to this email.",
        "Include your registration ID <strong", "Chat on WhatsApp", "Visit website",
        "You received this email because you registered for KVAMUN 2027.",
    ):
        assert text in received_html, text
    for text in (
        "Test, we\u2019ve got your registration!", "Registration ID: TEST-000",
        "Committee preference 1: United Nations Security Council",
        "Portfolio preference 1: India", "Portfolio preference 2: France",
        "Committee preference 2: Lok Sabha", "Portfolio preference: Rahul Gandhi",
        "What to do now:", "Dates (tentative): 17\u201318 April 2027",
        "Venue: Kaanger Valley Academy, Raipur",
        "Need help? Just reply to this email.", "Chat on WhatsApp", "Visit website",
    ):
        assert text in received_text, text
    assert "Second preference" not in received_html and "2nd committee" not in received_html
    assert "Backup" not in received_html and "payment_rejected" not in received_html

    subject, confirmed_html, confirmed_text = server.render_email(
        "allotment_confirmed", **ctx,
        allotted_committee="United Nations Security Council", allotted_portfolio="India",
    )
    assert subject == "KVAMUN 2027 \u2014 Registration confirmed"
    for text in (
        "Fully registered", "Test, your seat is confirmed!",
        "You\u2019re fully registered for KVAMUN 2027. Here is your allotment.",
        "\u2713 Registered", "\u2713 Allotment", "Your allotment", "ID: TEST-000",
        "Your committee", "United Nations Security Council",
        "Your portfolio", "India", "How to prepare",
        "Study your agenda", "Research your portfolio", "Draft an opening speech",
        "Dates (tentative)", "17\u201318 April 2027", "Kaanger Valley Academy, Raipur",
        "Need help? Just reply to this email.", "Chat on WhatsApp", "Visit website",
    ):
        assert text in confirmed_html, text
    for text in (
        "Test, your seat is confirmed!",
        "You\u2019re fully registered for KVAMUN 2027. Here is your allotment.",
        "Registration ID: TEST-000",
        "Committee: United Nations Security Council", "Portfolio: India",
        "How to prepare:", "Study your agenda", "Research your portfolio",
        "Draft an opening speech", "Dates (tentative): 17\u201318 April 2027",
    ):
        assert text in confirmed_text, text

    bad_ctx = dict(ctx, name="<b>Evil</b>", committee_preference="<script>alert(1)</script>")
    html = server.render_email("registration_received", **bad_ctx)[1]
    assert "<script>alert(1)</script>" not in html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
    assert "<b>Evil</b>" not in html


async def test_payment_rejected_email_is_removed(client):
    assert server.ALLOWED_EMAIL_KINDS == {"registration_received", "allotment_confirmed"}
    with pytest.raises(ValueError):
        server.render_email(
            "payment_rejected", site_url="https://www.kvamun.com",
            name="Test Delegate", reg_id="TEST-000",
        )
    reg = await _register(client)
    r = await client.post(
        f"/api/admin/registrations/{reg['id']}/resend",
        json={"type": "payment_rejected"},
        headers=ADMIN,
    )
    assert r.status_code == 400


# ---------- Brevo HTTPS email provider ----------
def _brevo_env(monkeypatch, **over):
    values = {
        "EMAIL_PROVIDER": "brevo",
        "EMAIL_API_KEY": "test-brevo-key",
        "MAIL_FROM_EMAIL": "sender@example.com",
        "MAIL_FROM_NAME": "KVAMUN 2027",
        "MAIL_REPLY_TO": "reply@example.com",
        "BREVO_API_URL": "https://api.brevo.test/v3/smtp/email",
    }
    values.update(over)
    for name, value in values.items():
        monkeypatch.setattr(server, name, value)


async def test_brevo_send_uses_https_api_and_preserves_content(monkeypatch):
    _brevo_env(monkeypatch)
    captured = {}

    class FakeResponse:
        status = 201
        def read(self):
            return b'{"messageId": "<brevo-msg@example>"}'
        def __enter__(self):
            return self
        def __exit__(self, *exc):
            return False

    def fake_urlopen(req, timeout=None):
        captured["url"] = req.full_url
        captured["method"] = req.get_method()
        captured["headers"] = {k.lower(): v for k, v in req.header_items()}
        captured["payload"] = json.loads(req.data.decode("utf-8"))
        captured["timeout"] = timeout
        return FakeResponse()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    html = '<p>Hello</p><img src="https://www.kvamun.com/images/logo.png">'
    result = server._brevo_send("delegate@example.com", "Delegate", "Hello", html, "Hello text")

    assert result == {
        "success": True,
        "error": None,
        "message_id": "<brevo-msg@example>",
        "response": "brevo accepted (HTTP 201)",
    }
    assert captured["url"] == "https://api.brevo.test/v3/smtp/email"
    assert captured["method"] == "POST"
    assert captured["headers"]["api-key"] == "test-brevo-key"
    assert captured["headers"]["content-type"] == "application/json"
    assert captured["timeout"] == 20
    payload = captured["payload"]
    assert payload["sender"] == {"name": "KVAMUN 2027", "email": "sender@example.com"}
    assert payload["to"] == [{"email": "delegate@example.com", "name": "Delegate"}]
    assert payload["subject"] == "Hello"
    assert payload["htmlContent"] == html  # hosted logo kept; no cid rewrite
    assert payload["textContent"] == "Hello text"
    assert payload["replyTo"] == {"email": "reply@example.com"}


async def test_brevo_http_error_is_reported_without_leaking_key(monkeypatch):
    _brevo_env(monkeypatch)
    body = b'{"code":"unauthorized","message":"Key not found"}'

    def fake_urlopen(req, timeout=None):
        raise urllib.error.HTTPError(req.full_url, 401, "Unauthorized", {}, io.BytesIO(body))

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    result = server._brevo_send("delegate@example.com", "Delegate", "Hello", "<p>Hi</p>", "Hi")
    assert result["success"] is False and result["message_id"] is None
    assert "Brevo API error (HTTP 401)" in result["error"]
    assert "Key not found" in result["error"]
    assert "test-brevo-key" not in result["error"]


async def test_brevo_provider_routes_admin_test_and_logs_provider(client, monkeypatch):
    _brevo_env(monkeypatch)
    seen = {}

    def fake_brevo(to_email, to_name, subject, html_body, text_body):
        seen["to"] = to_email
        return {"success": True, "error": None, "message_id": "<brevo-test@x>", "response": "brevo accepted (HTTP 201)"}

    monkeypatch.setattr(server, "_brevo_send", fake_brevo)
    assert server._email_configured() is True
    r = await client.post("/api/admin/email/test", headers=ADMIN, json={"to": "me@example.com"})
    assert r.status_code == 200 and r.json()["status"] == "sent"
    assert seen["to"] == "me@example.com"
    log = (await client.get("/api/admin/email-log", headers=ADMIN)).json()["logs"]
    assert log and log[0]["provider"] == "brevo" and log[0]["status"] == "sent"


async def test_brevo_background_send_uses_provider_and_retries(client, monkeypatch):
    _brevo_env(monkeypatch)
    assert server._email_configured() is True
    attempts = []

    def fake_brevo(*args):
        attempts.append(args[0])
        if len(attempts) == 1:
            return {"success": False, "error": "temporary", "message_id": None, "response": None}
        return {"success": True, "error": None, "message_id": "<brevo-retry@x>", "response": "brevo accepted (HTTP 201)"}

    real_sleep = asyncio.sleep
    async def fast_sleep(_):
        await real_sleep(0)
    monkeypatch.setattr(server, "_brevo_send", fake_brevo)
    monkeypatch.setattr(server.asyncio, "sleep", fast_sleep)
    r = await client.post("/api/registrations", json=reg_payload(1))
    assert r.status_code == 200
    await real_sleep(0.1)
    assert attempts == ["delegate1@example.com", "delegate1@example.com"]
    logs = (await client.get("/api/admin/email-log", headers=ADMIN)).json()["logs"]
    assert logs and logs[0]["provider"] == "brevo" and logs[0]["status"] == "sent"


async def test_email_provider_config_checks(monkeypatch):
    _brevo_env(monkeypatch)
    assert server._email_configured() is True
    monkeypatch.setattr(server, "EMAIL_API_KEY", "")
    assert server._email_configured() is False
    _brevo_env(monkeypatch, MAIL_FROM_EMAIL="")
    assert server._email_configured() is False
    monkeypatch.setattr(server, "EMAIL_PROVIDER", "carrier-pigeon")
    assert server._email_configured() is False
    result = server._send_email_now("a@example.com", "A", "S", "<p>x</p>", "x")
    assert result["success"] is False and "Unsupported EMAIL_PROVIDER" in result["error"]


# ---------- matrix ----------
async def test_matrix_marks_taken_only_after_allotment(client):
    async def ls_items():
        matrix = (await client.get("/api/portfolio-matrix")).json()
        ls = next(c for c in matrix["committees"] if c["name"] == "Lok Sabha")
        return {i["name"]: i for g in ls["groups"] for i in g["items"]}

    reg = await _register(client)
    preferred_only = await ls_items()
    assert preferred_only["Rahul Gandhi"]["available"] is True
    assert preferred_only["Rahul Gandhi"]["taken"] is False
    assert preferred_only["Priyanka Gandhi"]["available"] is True

    await client.post(f"/api/admin/payments/{reg['id']}/verify", json={}, headers=ADMIN)
    await client.post(
        f"/api/admin/allotment/{reg['id']}",
        json={"committee": "Lok Sabha", "portfolio": "Rahul Gandhi"},
        headers=ADMIN,
    )
    allotted = await ls_items()
    assert allotted["Rahul Gandhi"]["available"] is False
    assert allotted["Rahul Gandhi"]["taken"] is True
    assert allotted["Priyanka Gandhi"]["available"] is True


async def test_reserved_portfolio_stays_open_for_applications(client):
    created = await client.post(
        "/api/admin/portfolios",
        headers=ADMIN,
        json={
            "committee": "Reserved Test Committee",
            "group": "Important",
            "name": "Key Portfolio",
            "slots": 1,
            "status": "reserved",
        },
    )
    assert created.status_code == 200

    async def matrix_item():
        matrix = (await client.get("/api/portfolio-matrix")).json()
        committee = next(c for c in matrix["committees"] if c["name"] == "Reserved Test Committee")
        return next(i for g in committee["groups"] for i in g["items"] if i["name"] == "Key Portfolio")

    item = await matrix_item()
    assert item["status"] == "reserved"
    assert item["available"] is True
    assert item["taken"] is False

    reg = await client.post(
        "/api/registrations",
        json=reg_payload(
            1,
            committee_preference="Reserved Test Committee",
            portfolio_preference="Key Portfolio",
            portfolio_preference_alt="Key Portfolio",
        ),
    )
    assert reg.status_code == 200

    # A confirmed allotment still fills a reserved portfolio's slot.
    await client.post(f"/api/admin/payments/{reg.json()['id']}/verify", json={}, headers=ADMIN)
    allot = await client.post(
        f"/api/admin/allotment/{reg.json()['id']}",
        json={"committee": "Reserved Test Committee", "portfolio": "Key Portfolio"},
        headers=ADMIN,
    )
    assert allot.status_code == 200
    closed = await matrix_item()
    assert closed["status"] == "allotted"
    assert closed["available"] is False
    assert closed["taken"] is True


async def test_config_has_countdown_start(client):
    assert "T" in (await client.get("/api/config")).json()["event_start"]


async def test_frontend_serving(client, tmp_path, monkeypatch):
    """Built site is served by the API server; SPA routes work; missing assets 404; no path escape."""
    import importlib
    build = tmp_path / "build"; (build / "static").mkdir(parents=True)
    (build / "index.html").write_text("<html>APP</html>"); (build / "static" / "a.js").write_text("x=1")
    (build / "status").mkdir(); (build / "status" / "index.html").write_text("<html>STATUS</html>")
    (tmp_path / "secret.txt").write_text("SECRET")
    monkeypatch.setenv("FRONTEND_BUILD_DIR", str(build))
    mod = importlib.reload(server)
    import httpx
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=mod.app), base_url="http://t") as c:
        assert (await c.get("/status")).text == "<html>STATUS</html>"
        assert (await c.get("/elsewhere")).text == "<html>APP</html>"
        assert (await c.get("/static/a.js")).text == "x=1"
        assert (await c.get("/static/missing.js")).status_code == 404
        assert (await c.get("/api/nope")).status_code == 404
        assert "SECRET" not in (await c.get("/..%2fsecret.txt")).text
    monkeypatch.delenv("FRONTEND_BUILD_DIR")
    importlib.reload(server)
