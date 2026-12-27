"""Test harness: real FastAPI app, in-memory MongoDB stand-in, fake SMTP. Nothing leaves your machine."""
import os
import sys
from pathlib import Path

import pytest
import pytest_asyncio

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

os.environ.update({
    "MONGO_URL": "mongodb://unused",
    "DB_NAME": "kvamun_test",
    "ADMIN_KEY": "test-admin-key-0123456789",
    "KVA_ACCESS_CODE": "kva-secret",
    "UPI_ID": "test@upi",
    "UPI_PAYEE_NAME": "Test Payee",
    "BASE_FEE": "1000",
    "KVA_FEE": "600",
    "SMTP_USER": "sender@example.com",
    "SMTP_PASSWORD": "app-password",
    "FRONTEND_BUILD_DIR": str(BACKEND / "tests" / "_no_build"),
})

import motor.motor_asyncio as _motor  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

_motor.AsyncIOMotorClient = AsyncMongoMockClient  # server.py imports this name

import server  # noqa: E402
import httpx  # noqa: E402

ADMIN = {"x-admin-key": os.environ["ADMIN_KEY"]}


@pytest.fixture(autouse=True)
def sent_emails(monkeypatch):
    """Capture every email instead of sending it."""
    sent = []

    def fake_send(to_email, to_name, subject, html_body, text_body):
        sent.append({"to": to_email, "subject": subject, "html": html_body, "text": text_body})
        return {"success": True, "error": None, "message_id": "<test@local>", "response": "ok"}

    monkeypatch.setattr(server, "_smtp_send", fake_send)
    return sent


@pytest_asyncio.fixture
async def client():
    await server.client.drop_database(os.environ["DB_NAME"])
    server._status_lookup_limiter.clear()
    await server.seed_discount_codes()
    await server.seed_portfolios()
    transport = httpx.ASGITransport(app=server.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


def reg_payload(n=1, **over):
    body = {
        "full_name": f"Delegate {n}",
        "email": f"delegate{n}@example.com",
        "phone": f"90000000{n:02d}",
        "guardian_name": "Guardian",
        "guardian_phone": "9111111111",
        "institution": "Test School",
        "committee_preference": "Lok Sabha",
        "portfolio_preference": "Rahul Gandhi",
        "portfolio_preference_alt": "Amit Shah",
        "previous_mun_experience": "KVAMUN 2026",
        "agreed_to_terms": True,
    }
    body.update(over)
    return body
