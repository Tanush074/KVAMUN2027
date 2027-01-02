import asyncio
import hmac
import secrets
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter, Query, HTTPException, Request, BackgroundTasks
from fastapi.responses import FileResponse, Response
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.errors import DuplicateKeyError
import csv
import hashlib
import io
import json
import os
import logging
import re
import time
from pathlib import Path
from urllib.parse import unquote, urlencode, urlparse
from email_templates import render_email
from excel_export import build_admin_workbook
from seed_data import PORTFOLIO_MATRIX, DEFAULT_DISCOUNT_CODES
import smtplib
import urllib.error
import urllib.request
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, make_msgid
from pydantic import BaseModel, Field, ConfigDict, EmailStr, ValidationError, field_validator, model_validator
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'kvamun2027')]

def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _env_int(name: str, default: int) -> int:
    raw = _env(name)
    try:
        return int(raw) if raw else default
    except ValueError:
        logging.getLogger(__name__).warning("%s=%r is not a whole number; using %s", name, raw, default)
        return default


# Short, readable registration IDs: KV27-8F3K9Q
# 32 unambiguous characters, 6 random positions -> over 1 billion combinations.
REGISTRATION_ID_PREFIX = "KV27-"
REGISTRATION_ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
REGISTRATION_ID_LENGTH = 6


def _new_registration_id() -> str:
    return REGISTRATION_ID_PREFIX + "".join(
        secrets.choice(REGISTRATION_ID_ALPHABET) for _ in range(REGISTRATION_ID_LENGTH)
    )


# ---------------- Configuration (everything below is editable from backend/.env) ----------------
# Fees (INR)
# These env values are the default registration phase. Admin -> Phase & fees can
# save a live override in MongoDB; existing registrations keep their stored fee.
BASE_FEE = _env_int("BASE_FEE", 1199)
KVA_FEE = _env_int("KVA_FEE", 999)
FEE_LABEL = _env("FEE_LABEL", "Early Bird")
FEE_PHASE_KEY = "fee_phase"


def _env_fee_settings() -> dict:
    """Default phase details from Render/env, used when no admin override exists."""
    return {"fee_label": FEE_LABEL, "base_fee": BASE_FEE, "kva_fee": KVA_FEE}


def _coerce_fee_int(value, fallback: int) -> int:
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return fallback


async def _get_fee_settings() -> dict:
    """Current registration phase: admin override in MongoDB, else env defaults."""
    doc = await db.settings.find_one({"_id": FEE_PHASE_KEY})
    defaults = _env_fee_settings()
    if not doc:
        return {**defaults, "is_custom": False, "updated_at": None}
    label = " ".join(str(doc.get("fee_label") or "").split()) or defaults["fee_label"]
    return {
        "fee_label": label,
        "base_fee": _coerce_fee_int(doc.get("base_fee"), defaults["base_fee"]),
        "kva_fee": _coerce_fee_int(doc.get("kva_fee"), defaults["kva_fee"]),
        "is_custom": True,
        "updated_at": doc.get("updated_at"),
    }

# Access
ADMIN_KEY = _env("ADMIN_KEY")
KVA_ACCESS_CODE = _env("KVA_ACCESS_CODE").upper()

# UPI payment (manual verification — no payment gateway needed)
UPI_ID = _env("UPI_ID", "kvamun2027@upi")
UPI_PAYEE_NAME = _env("UPI_PAYEE_NAME") or _env("UPI_NAME") or "Kaanger Valley Academy MUN 2027"

# Public contact details shown on the website and in emails
WHATSAPP_NUMBER = _env("WHATSAPP_NUMBER", "919179583102")
CONTACT_EMAIL = _env("CONTACT_EMAIL", "support@kvamun.com")
WHATSAPP_LINK = f"https://wa.me/{WHATSAPP_NUMBER}"

# Email (SMTP)
SMTP_HOST = _env("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = _env_int("SMTP_PORT", 587)
SMTP_USER = _env("SMTP_USER")
SMTP_PASSWORD = _env("SMTP_PASSWORD").replace(" ", "")  # Google shows app passwords in 4 groups; spaces are harmless
SMTP_USE_TLS = _env("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes", "on")
MAIL_FROM_EMAIL = _env("MAIL_FROM_EMAIL") or SMTP_USER
MAIL_FROM_NAME = _env("MAIL_FROM_NAME", "KVAMUN 2027")
MAIL_REPLY_TO = _env("MAIL_REPLY_TO")
# Email transport: "smtp" (default) or "brevo" (HTTPS API, works on hosts that block SMTP ports).
EMAIL_PROVIDER = (_env("EMAIL_PROVIDER", "smtp") or "smtp").lower()
EMAIL_API_KEY = _env("EMAIL_API_KEY")  # Brevo API key, used when EMAIL_PROVIDER=brevo
BREVO_API_URL = _env("BREVO_API_URL", "https://api.brevo.com/v3/smtp/email")
EMAIL_DAILY_LIMIT = _env_int("EMAIL_DAILY_LIMIT", 450)
_EMAIL_LOGO_ENV = _env("EMAIL_LOGO_PATH")
EMAIL_LOGO_PATH = (
    Path(_EMAIL_LOGO_ENV)
    if _EMAIL_LOGO_ENV
    else ROOT_DIR.parent / "frontend" / "public" / "images" / "logo.png"
)

# Event details used in emails and on the website
SITE_URL = _env("SITE_URL", "http://localhost:3000").rstrip("/")
EVENT_DATES = _env("EVENT_DATES", "17th-18th April 2027 (Tentative)")
EVENT_VENUE = _env("EVENT_VENUE", "Kaanger Valley Academy, Raipur")
EVENT_START = _env("EVENT_START", "2027-04-17T09:00:00+05:30")  # drives the countdown timer

# Optional: serve the built React app from this same server (one URL for everything).
FRONTEND_BUILD_DIR = Path(_env("FRONTEND_BUILD_DIR") or ROOT_DIR.parent / "frontend" / "build")

# In-memory rate limiter for /api/status/lookup (10 requests/min/IP)
_status_lookup_limiter: dict[str, list[float]] = {}


INDEXES: dict[str, list[IndexModel]] = {
    "registrations": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        # Hard guarantees against double registration (the API also checks, this closes the race window).
        IndexModel([("email", ASCENDING)], name="email_unique", unique=True,
                   partialFilterExpression={"email": {"$type": "string"}}),
        IndexModel([("phone", ASCENDING)], name="phone_unique", unique=True,
                   partialFilterExpression={"phone": {"$type": "string"}}),
        IndexModel([("utr", ASCENDING)], name="utr_unique", unique=True,
                   partialFilterExpression={"utr": {"$type": "string"}}),
        IndexModel([("created_at", DESCENDING)], name="created_at_desc"),
        IndexModel([("allotted_committee", ASCENDING), ("allotted_portfolio", ASCENDING)],
                   name="allotment_portfolio"),
        IndexModel([("payment_status", ASCENDING)], name="payment_status"),
        # Unique slot guard: two admins can never claim the same slot in a portfolio.
        IndexModel(
            [("allotted_committee", ASCENDING), ("allotted_portfolio", ASCENDING), ("allotment_slot", ASCENDING)],
            name="allotment_slot_unique",
            unique=True,
            partialFilterExpression={"allotment_status": "allotted", "allotment_slot": {"$gte": 1}},
        ),
    ],
    "campus_ambassadors": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email_unique", unique=True,
                   partialFilterExpression={"email": {"$type": "string"}}),
        IndexModel([("created_at", DESCENDING)], name="created_at_desc"),
    ],
    "discount_codes": [
        IndexModel([("code", ASCENDING)], name="code", unique=True),
    ],
    "portfolios": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("committee", ASCENDING), ("name", ASCENDING)], name="committee_name"),
    ],
}


async def ensure_indexes() -> None:
    # The old non-unique "email" index is replaced by "email_unique".
    with suppress(Exception):
        await db.registrations.drop_index("email")
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logging.getLogger(__name__).error(
                    "ensure_indexes(%s.%s) failed (existing duplicate data?): %s", collection, model.document["name"], exc)


async def seed_discount_codes() -> None:
    """Insert the default institutional codes once (only when none exist). Manage them in /admin afterwards."""
    if await db.discount_codes.find_one({}, {"_id": 1}):
        return
    await db.discount_codes.insert_many([
        {"code": code, "discount_amount": amount, "description": description}
        for code, amount, description in DEFAULT_DISCOUNT_CODES
    ])


async def seed_portfolios() -> None:
    """One-time import of the hardcoded matrix into MongoDB (only when empty)."""
    existing = await db.portfolios.find_one({}, {"_id": 1})
    if existing:
        return
    order = 0
    docs = []
    for committee, groups in PORTFOLIO_MATRIX.items():
        for group in groups:
            for item in group["items"]:
                docs.append({
                    "id": str(uuid.uuid4()),
                    "committee": committee,
                    "group": group["group"],
                    "name": item["name"],
                    "slots": int(item.get("slots", 1)),
                    "active": True,
                    "status": "available",
                    "order": order,
                })
                order += 1
    if docs:
        await db.portfolios.insert_many(docs)
        logging.getLogger(__name__).info("seed_portfolios: imported %s portfolios", len(docs))


class PortfolioBase(BaseModel):
    committee: str = Field(min_length=1, max_length=120)
    group: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=200)
    slots: int = Field(default=1, ge=1, le=1000)
    active: bool = True
    status: str = Field(default="available", pattern="^(available|reserved|allotted|inactive)$")

    @field_validator("committee", "group", "name")
    @classmethod
    def _normalize_text(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("must not be blank")
        return value


class PortfolioCreate(PortfolioBase):
    order: Optional[int] = Field(default=None, ge=0)


class PortfolioUpdate(BaseModel):
    committee: Optional[str] = Field(default=None, min_length=1, max_length=120)
    group: Optional[str] = Field(default=None, min_length=1, max_length=120)
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    slots: Optional[int] = Field(default=None, ge=1, le=1000)
    active: Optional[bool] = None
    status: Optional[str] = Field(default=None, pattern="^(available|reserved|allotted|inactive)$")
    order: Optional[int] = Field(default=None, ge=0)

    @field_validator("committee", "group", "name")
    @classmethod
    def _normalize_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        value = " ".join(value.split())
        if not value:
            raise ValueError("must not be blank")
        return value

    @model_validator(mode="after")
    def _require_a_change(self):
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")
        return self


class PortfolioOut(PortfolioBase):
    model_config = ConfigDict(extra="ignore")

    id: str
    order: int = 0
    stored_status: Optional[str] = None

    # Older bulk imports stored status: null; treat it as available instead of
    # letting response validation fail and taking the whole admin list down.
    @field_validator("status", mode="before")
    @classmethod
    def _status_from_store(cls, value):
        return value or "available"


class PortfolioBulkRow(PortfolioBase):
    active: Optional[bool] = None
    status: Optional[str] = Field(default=None, pattern="^(available|reserved|allotted|inactive)$")
    order: Optional[int] = Field(default=None, ge=0)


class CampusAmbassadorCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    grade: str = Field(min_length=1, max_length=40)
    school: str = Field(min_length=2, max_length=200)
    phone: str = Field(min_length=8, max_length=20)
    email: EmailStr
    experience: str = Field(min_length=2, max_length=1000)
    why_join: str = Field(min_length=2, max_length=1000)


class CampusAmbassador(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    full_name: str
    grade: str
    school: str
    phone: str
    email: str
    experience: str
    why_join: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


@asynccontextmanager
async def lifespan(_: FastAPI):
    _log_config_warnings()
    index_task = asyncio.create_task(ensure_indexes())
    await seed_discount_codes()
    await seed_portfolios()
    try:
        yield
    finally:
        index_task.cancel()
        with suppress(asyncio.CancelledError):
            await index_task
        client.close()


app = FastAPI(title="KVAMUN 2027 API", lifespan=lifespan)
api_router = APIRouter(prefix="/api")


class RegistrationCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=8, max_length=20)
    guardian_name: str = Field(min_length=2, max_length=120)
    guardian_phone: str = Field(min_length=8, max_length=20)
    institution: str = Field(min_length=2, max_length=200)
    committee_preference: str = Field(min_length=2, max_length=120)
    committee_preference_2: Optional[str] = Field(default=None, max_length=120)
    portfolio_preference: str = Field(min_length=2, max_length=120)
    portfolio_preference_alt: str = Field(min_length=2, max_length=120)
    portfolio_preference_2: Optional[str] = Field(default=None, max_length=120)
    is_kva: bool = False
    kva_access: Optional[str] = Field(default=None, max_length=40)
    discount_code: Optional[str] = Field(default=None, max_length=40)
    referred_by: Optional[str] = Field(default=None, max_length=200)
    previous_mun_experience: str = Field(min_length=2, max_length=1000)
    agreed_to_terms: bool = False

    @field_validator("previous_mun_experience", mode="before")
    @classmethod
    def _clean_previous_mun_experience(cls, value):
        if value is None:
            raise ValueError("Please share your previous MUN experience, or write NA if you have none")
        cleaned = str(value).strip()
        if len(cleaned) < 2:
            raise ValueError("Please share your previous MUN experience, or write NA if you have none")
        return cleaned


class Registration(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=_new_registration_id)
    full_name: str
    email: str
    phone: str
    guardian_name: str
    guardian_phone: str
    institution: str
    committee_preference: str
    committee_preference_2: Optional[str] = None
    portfolio_preference: str
    portfolio_preference_alt: str
    portfolio_preference_2: Optional[str] = None
    is_kva: bool = False
    discount_code: Optional[str] = None
    discount_applied: int = 0
    fee_due: int = BASE_FEE
    fee_phase: Optional[str] = None  # phase name at the time of registration
    referred_by: Optional[str] = Field(default=None, max_length=200)
    # Payment fields (Phase 3)
    payment_status: str = "unpaid"  # unpaid | pending_verification | verified | rejected
    amount_due: int = BASE_FEE
    utr: Optional[str] = None  # UPI transaction reference (12 digits)
    payment_screenshot_url: Optional[str] = None
    payment_submitted_at: Optional[datetime] = None
    verified_at: Optional[datetime] = None
    verified_by: Optional[str] = None
    reject_reason: Optional[str] = None
    waitlist: bool = False  # auto-set when preferred portfolio is full
    # Allotment fields (Phase 1)
    allotted_committee: Optional[str] = None
    allotted_portfolio: Optional[str] = None
    allotment_status: str = "none"  # none | allotted
    allotment_slot: Optional[int] = None  # internal: unique slot guard per portfolio
    allotted_at: Optional[datetime] = None
    allotted_by: Optional[str] = None
    allotment_note: Optional[str] = None
    fully_registered: bool = False  # payment verified AND allotment present
    previous_mun_experience: Optional[str] = None
    agreed_to_terms: bool = False
    terms_accepted_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


@api_router.get("/")
async def root():
    return {"message": "Kaanger Valley Academy MUN API"}


@api_router.get("/health")
async def health():
    return {"ok": True}


@api_router.get("/config")
async def public_config():
    """Everything the website needs to display. Edit values in admin or backend/.env, no rebuild required."""
    fee_settings = await _get_fee_settings()
    return {
        "base_fee": fee_settings["base_fee"],
        "kva_fee": fee_settings["kva_fee"],
        "fee_label": fee_settings["fee_label"],
        "currency": "INR",
        "upi_id": UPI_ID,
        "upi_payee_name": UPI_PAYEE_NAME,
        "whatsapp_number": WHATSAPP_NUMBER,
        "contact_email": CONTACT_EMAIL,
        "event_dates": EVENT_DATES,
        "event_venue": EVENT_VENUE,
        "event_start": EVENT_START,
    }


@api_router.get("/discount-codes/validate")
async def validate_discount_code(code: str = Query(min_length=2, max_length=40), kva: bool = False):
    fee_settings = await _get_fee_settings()
    base = fee_settings["kva_fee"] if kva else fee_settings["base_fee"]
    doc = await db.discount_codes.find_one(
        {"code": code.strip().upper()}, {"_id": 0}
    )
    if not doc:
        return {"valid": False, "discount_amount": 0, "fee_due": base}
    fee_due = max(0, base - int(doc["discount_amount"]))
    return {
        "valid": True,
        "discount_amount": int(doc["discount_amount"]),
        "fee_due": fee_due,
        "code": doc["code"],
    }


async def _matrix_taken_counts() -> tuple[dict[tuple[str, str], int], set[tuple[str, str]]]:
    """Per-portfolio allotment counts used for public matrix and admin status.

    Preferences alone never mark a portfolio taken; only a confirmed allotment does.
    """
    allotted = await _allotted_counts()
    return allotted, set(allotted)


def _effective_portfolio_status(
    stored_status: str,
    slots: int,
    taken_count: int,
    has_allotment: bool,
) -> str:
    """Status shown to users: mirrors the public portfolio matrix availability.

    A portfolio becomes Allotted only when its slots are filled by confirmed
    allotments; unpaid delegate preferences do not affect availability.
    """
    if stored_status in ("reserved", "inactive"):
        return stored_status
    if slots > 1:
        if stored_status == "available" and max(0, slots - taken_count) <= 0:
            return "allotted"
        return stored_status
    if has_allotment or taken_count > 0:
        return "allotted"
    return stored_status


@api_router.get("/portfolio-matrix")
async def portfolio_matrix():
    """Live portfolio availability: a portfolio is taken only when actually allotted."""
    taken, allotted_keys = await _matrix_taken_counts()

    docs = await db.portfolios.find({"active": True}, {"_id": 0}).sort("order", ASCENDING).to_list(5000)
    committees = []
    committee_index = {}
    group_index = {}
    for doc in docs:
        committee_name = doc.get("committee")
        group_name = doc.get("group")
        item_name = doc.get("name")
        if not committee_name or not group_name or not item_name:
            continue
        if committee_name not in committee_index:
            committee_index[committee_name] = len(committees)
            committees.append({"name": committee_name, "groups": []})
        committee = committees[committee_index[committee_name]]
        group_key = (committee_name, group_name)
        if group_key not in group_index:
            group_index[group_key] = len(committee["groups"])
            committee["groups"].append({"group": group_name, "items": []})
        group = committee["groups"][group_index[group_key]]

        key = (committee_name, item_name)
        slots = int(doc.get("slots") or 1)
        status = doc.get("status") or "available"
        has_allotment = key in allotted_keys
        count = taken.get(key, 0)
        # "reserved" marks an important portfolio and stays open for applications.
        # Only manually "allotted" and "inactive" portfolios are blocked.
        blocked = status in ("allotted", "inactive")
        # slots > 1 keeps the original capacity response; single slots keep the boolean response.
        if slots > 1:
            remaining = max(0, slots - count) if not blocked else 0
            group["items"].append({"name": item_name, "slots": slots,
                                   "taken": count, "remaining": remaining,
                                   "status": status, "available": not blocked and remaining > 0})
        else:
            is_taken = has_allotment or count > 0 or status == "allotted"
            item_status = "allotted" if is_taken else status
            group["items"].append({"name": item_name, "taken": is_taken,
                                   "status": item_status,
                                   "available": not blocked and not is_taken})
    return {"committees": committees}


@api_router.get("/kva/verify")
async def kva_verify(code: str = Query(min_length=2, max_length=40)):
    return {"valid": _kva_code_ok(code)}


def _kva_code_ok(code: Optional[str]) -> bool:
    """Constant-time check of the KVA student access code. An unset code never matches."""
    code = (code or "").strip().upper()
    if not KVA_ACCESS_CODE or not code:
        return False
    return hmac.compare_digest(code.encode(), KVA_ACCESS_CODE.encode())


_registration_lock = asyncio.Lock()


@api_router.post("/registrations", response_model=Registration)
async def create_registration(input: RegistrationCreate, background_tasks: BackgroundTasks):
    if not input.agreed_to_terms:
        raise HTTPException(status_code=400, detail="Please accept the Terms & Conditions to register")
    if input.committee_preference_2 and not (input.portfolio_preference_2 or "").strip():
        raise HTTPException(status_code=400, detail="Portfolio preference is required for your backup committee")
    if input.committee_preference_2 and input.committee_preference_2 == input.committee_preference:
        raise HTTPException(status_code=400, detail="Your backup committee must be different from your first choice")

    # Committees come from the database (managed in /admin); reject names that do not exist.
    known = set(await db.portfolios.distinct("committee", {"active": True}))
    if known:
        for chosen in (input.committee_preference, input.committee_preference_2):
            if chosen and chosen not in known:
                raise HTTPException(status_code=400, detail=f"Unknown committee: {chosen}")

    email = input.email.strip().lower()
    phone = input.phone.strip()
    if input.is_kva and not _kva_code_ok(input.kva_access):
        raise HTTPException(status_code=403, detail="Invalid KVA student access code")
    discount = 0
    code = None
    if input.discount_code and input.discount_code.strip() and not input.is_kva:
        code = input.discount_code.strip().upper()
        doc = await db.discount_codes.find_one({"code": code}, {"_id": 0})
        if not doc:
            raise HTTPException(status_code=400, detail="Invalid institutional discount code")
        discount = int(doc["discount_amount"])

    fee_settings = await _get_fee_settings()
    fee = max(0, (fee_settings["kva_fee"] if input.is_kva else fee_settings["base_fee"]) - discount)
    dup_detail = "This email or phone number is already registered. Contact us on WhatsApp if you need changes."

    async with _registration_lock:
        if await db.registrations.find_one({"$or": [{"email": email}, {"phone": phone}]}, {"_id": 1}):
            raise HTTPException(status_code=409, detail=dup_detail)
        data = input.model_dump(exclude={"discount_code", "email", "phone", "referred_by"})
        reg = Registration(
            **data,
            email=email,
            phone=phone,
            referred_by=(input.referred_by or "").strip() or None,
            discount_code=code,
            discount_applied=discount,
            fee_due=fee,
            amount_due=fee,
            fee_phase=fee_settings["fee_label"],
            terms_accepted_at=datetime.now(timezone.utc),
        )
        doc = reg.model_dump()
        doc["created_at"] = doc["created_at"].isoformat()
        doc["terms_accepted_at"] = doc["terms_accepted_at"].isoformat()
        # Keep short IDs collision-free even as the delegate count grows.
        for _ in range(8):
            if not await db.registrations.find_one({"id": reg.id}, {"_id": 1}):
                break
            reg.id = _new_registration_id()
            doc["id"] = reg.id
        try:
            await db.registrations.insert_one(doc)
        except DuplicateKeyError:
            raise HTTPException(status_code=409, detail=dup_detail)

    # Auto-waitlist only when the preferred single-slot portfolio is already
    # filled by a confirmed allotment; preferences alone do not fill a seat.
    try:
        pf = await db.portfolios.find_one(
            {"committee": input.committee_preference, "name": input.portfolio_preference}, {"_id": 0}
        )
        if pf and int(pf.get("slots", 1)) <= 1:
            held_count = await db.registrations.count_documents({
                "allotment_status": "allotted",
                "allotted_committee": input.committee_preference,
                "allotted_portfolio": input.portfolio_preference,
            })
            if held_count >= 1:
                await db.registrations.update_one({"id": reg.id}, {"$set": {"waitlist": True}})
                reg.waitlist = True
    except Exception as exc:
        logging.getLogger(__name__).warning("Waitlist check failed for %s: %s", reg.id, exc)
    # Registration-received email (background).
    _send_templated_email("registration_received", email, background_tasks, doc)
    return reg


# ---------------- Free "Jugaad" Payment endpoints (Phase 3) ----------------

# ---------------- Email (SMTP or Brevo HTTPS API) ----------------


def _smtp_configured() -> bool:
    """True when SMTP credentials are present."""
    return bool(SMTP_HOST and SMTP_USER and SMTP_PASSWORD)


def _brevo_configured() -> bool:
    """True when the Brevo API key and a sender address are present."""
    return bool(EMAIL_API_KEY and MAIL_FROM_EMAIL)


def _email_configured() -> bool:
    """True when the selected email provider has everything it needs."""
    if EMAIL_PROVIDER == "brevo":
        return _brevo_configured()
    if EMAIL_PROVIDER == "smtp":
        return _smtp_configured()
    return False


def _smtp_send(to_email: str, to_name: str, subject: str, html_body: str, text_body: str) -> dict:
    """Send one email over SMTP. Returns {success, error, message_id, response}."""
    if not _smtp_configured():
        return {
            "success": False,
            "error": "SMTP not configured (SMTP_USER/SMTP_PASSWORD missing)",
            "message_id": None,
            "response": None,
        }

    sender_email = MAIL_FROM_EMAIL or SMTP_USER
    to_email = (to_email or "").strip().lower()

    # Embed the crest as a CID attachment so it renders even when SITE_URL is
    # localhost or otherwise unreachable from the recipient's mail client.
    logo_bytes = None
    try:
        if EMAIL_LOGO_PATH.is_file():
            logo_bytes = EMAIL_LOGO_PATH.read_bytes()
    except Exception as exc:
        logging.getLogger(__name__).warning("Email logo could not be read: %s", exc)

    if logo_bytes:
        html_body = re.sub(r'src="[^"]*/images/logo\.png"', 'src="cid:kvamun-logo"', html_body)

    try:
        msg = MIMEMultipart("related")
        msg["From"] = formataddr((MAIL_FROM_NAME, sender_email))
        msg["To"] = formataddr((to_name or to_email, to_email))
        msg["Subject"] = subject
        msg["Message-ID"] = make_msgid()
        if MAIL_REPLY_TO:
            msg["Reply-To"] = MAIL_REPLY_TO

        alternative = MIMEMultipart("alternative")
        alternative.attach(MIMEText(text_body, "plain", "utf-8"))
        alternative.attach(MIMEText(html_body, "html", "utf-8"))
        msg.attach(alternative)

        if logo_bytes:
            image = MIMEImage(logo_bytes, _subtype="png")
            image.add_header("Content-ID", "<kvamun-logo>")
            image.add_header("Content-Disposition", "inline", filename="logo.png")
            msg.attach(image)

        if SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20)
        else:
            server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20)
            server.ehlo()
            if SMTP_USE_TLS:
                server.starttls()
                server.ehlo()

        try:
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
        finally:
            try:
                server.quit()
            except Exception:
                pass

        return {
            "success": True,
            "error": None,
            "message_id": msg["Message-ID"],
            "response": "smtp accepted",
        }

    except smtplib.SMTPAuthenticationError as exc:
        err = (
            f"SMTP login rejected ({exc.smtp_code}): {exc.smtp_error!r}. "
            "For Gmail use a 16-character App Password with 2-Step Verification enabled."
        )
        logging.getLogger(__name__).error("SMTP auth failed for %s: %s", SMTP_USER, err)
        return {"success": False, "error": err, "message_id": None, "response": None}
    except Exception as exc:
        err = f"{type(exc).__name__}: {exc}"
        logging.getLogger(__name__).error("SMTP send failed to %s: %s", to_email, err)
        return {"success": False, "error": err, "message_id": None, "response": None}


def _brevo_send(to_email: str, to_name: str, subject: str, html_body: str, text_body: str) -> dict:
    """Send one email through Brevo's HTTPS transactional API. Returns {success, error, message_id, response}."""
    if not _brevo_configured():
        return {
            "success": False,
            "error": "Brevo not configured (EMAIL_API_KEY / MAIL_FROM_EMAIL missing)",
            "message_id": None,
            "response": None,
        }

    sender_email = MAIL_FROM_EMAIL or SMTP_USER
    to_email = (to_email or "").strip().lower()
    payload = {
        "sender": {"name": MAIL_FROM_NAME, "email": sender_email},
        "to": [{"email": to_email, "name": to_name or to_email}],
        "subject": subject,
        "htmlContent": html_body,
        "textContent": text_body,
    }
    if MAIL_REPLY_TO:
        payload["replyTo"] = {"email": MAIL_REPLY_TO}

    # Brevo's API has no CID-inline images, so the logo stays as the hosted
    # SITE_URL image already present in the template; html_body is sent as-is.
    request = urllib.request.Request(
        BREVO_API_URL,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "accept": "application/json",
            "content-type": "application/json",
            "api-key": EMAIL_API_KEY,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read().decode("utf-8", "replace")
            try:
                body = json.loads(raw) if raw else {}
            except ValueError:
                body = {}
            message_id = body.get("messageId") or make_msgid()
            return {
                "success": True,
                "error": None,
                "message_id": message_id,
                "response": f"brevo accepted (HTTP {response.status})",
            }
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        detail = raw
        try:
            parsed = json.loads(raw)
            detail = parsed.get("message") or parsed.get("error") or raw
        except ValueError:
            pass
        err = f"Brevo API error (HTTP {exc.code}): {str(detail)[:300]}"
        logging.getLogger(__name__).error("Brevo send failed to %s: %s", to_email, err)
        return {"success": False, "error": err, "message_id": None, "response": None}
    except Exception as exc:
        err = f"{type(exc).__name__}: {exc}"
        logging.getLogger(__name__).error("Brevo send failed to %s: %s", to_email, err)
        return {"success": False, "error": err, "message_id": None, "response": None}


def _send_email_now(to_email: str, to_name: str, subject: str, html_body: str, text_body: str) -> dict:
    """Send one email through the configured provider (SMTP by default, Brevo over HTTPS)."""
    if EMAIL_PROVIDER == "brevo":
        return _brevo_send(to_email, to_name, subject, html_body, text_body)
    if EMAIL_PROVIDER == "smtp":
        return _smtp_send(to_email, to_name, subject, html_body, text_body)
    return {
        "success": False,
        "error": f"Unsupported EMAIL_PROVIDER {EMAIL_PROVIDER!r} (use 'smtp' or 'brevo')",
        "message_id": None,
        "response": None,
    }


async def _today_sent_count() -> int:
    """Number of emails logged 'sent' today (UTC). Used for the daily-limit guard."""
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    try:
        return await db.email_log.count_documents({
            "status": "sent",
            "created_at": {"$gte": today.isoformat()},
        })
    except Exception:
        return 0


async def _email_send_background(
    to_email: str,
    to_name: str,
    subject: str,
    html_body: str,
    text_body: str,
    email_type: str | None = None,
    reg_id: str | None = None,
) -> None:
    """Background task: daily-limit guard, dedup, send via configured provider (retry once after 3s), log."""
    logger = logging.getLogger(__name__)
    to_email = (to_email or "").strip().lower()

    # Daily-limit guard: stop sending once today's quota is reached.
    if EMAIL_DAILY_LIMIT and await _today_sent_count() >= EMAIL_DAILY_LIMIT:
        try:
            await db.email_log.insert_one({
                "id": str(uuid.uuid4()),
                "to": to_email,
                "type": email_type or "unknown",
                "reg_id": reg_id,
                "provider": EMAIL_PROVIDER,
                "status": "skipped_limit",
                "message_id": None,
                "provider_response": None,
                "error": f"Daily email limit ({EMAIL_DAILY_LIMIT}) reached for today",
                "created_at": datetime.now(timezone.utc).isoformat(),
            })
        except Exception:
            pass
        logger.warning("Email skipped (daily limit reached): %s to %s", email_type, to_email)
        return

    # Skip a duplicate of the same email type for the same registration within 60s.
    if email_type and reg_id:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(seconds=60)).isoformat()
            existing = await db.email_log.find_one({
                "reg_id": reg_id,
                "type": email_type,
                "status": "sent",
                "created_at": {"$gte": cutoff},
            })
            if existing:
                logger.info(
                    "Email skipped (recent duplicate): %s to %s reg_id=%s",
                    email_type, to_email, reg_id,
                )
                return
        except Exception:
            pass  # dedup is best-effort

    # Send with one retry after 3 seconds on provider failure.
    result = await asyncio.to_thread(_send_email_now, to_email, to_name, subject, html_body, text_body)
    if not result["success"]:
        await asyncio.sleep(3)
        result = await asyncio.to_thread(_send_email_now, to_email, to_name, subject, html_body, text_body)

    try:
        await db.email_log.insert_one({
            "id": str(uuid.uuid4()),
            "to": to_email,
            "type": email_type or "unknown",
            "reg_id": reg_id,
            "provider": EMAIL_PROVIDER,
            "status": "sent" if result["success"] else "failed",
            "message_id": result["message_id"],
            "provider_response": result["response"],
            "error": result["error"],
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    except Exception as exc:
        logger.error("Failed to log email attempt: %s", exc)

    if result["success"]:
        logger.info("Email sent to %s: %s (message_id=%s)", to_email, subject, result["message_id"])
    else:
        logger.error("Email failed to %s: %s — %s", to_email, subject, result["error"])


def _send_email(
    to_email: str,
    to_name: str,
    subject: str,
    html_body: str,
    text_body: str,
    background_tasks: BackgroundTasks | None = None,
    email_type: str | None = None,
    reg_id: str | None = None,
) -> None:
    """Queue an email on the background task queue."""
    if not _email_configured():
        logging.getLogger(__name__).info(
            "Email skipped (email not configured): %s to %s", subject, to_email,
        )
        return
    if background_tasks is not None:
        background_tasks.add_task(
            _email_send_background, to_email, to_name, subject, html_body, text_body,
            email_type, reg_id,
        )


# ---------------- Email templates (two automatic emails only) ----------------

ALLOWED_EMAIL_KINDS = {"registration_received", "allotment_confirmed"}


def _send_templated_email(
    kind: str,
    to_email: str,
    background_tasks: BackgroundTasks | None,
    reg_dict: dict,
    **extra,
) -> None:
    """Render one of the two allowed emails from a registration document and queue it.

    Only registration_received and allotment_confirmed are sent.
    Any other kind is ignored. Rendering or sending failures never break the request.
    """
    if kind not in ALLOWED_EMAIL_KINDS:
        return
    try:
        reg = reg_dict or {}
        to_email = (to_email or reg.get("email") or "").strip().lower()
        if not to_email:
            return
        subject, html_body, text_body = render_email(
            kind,
            site_url=SITE_URL,
            name=reg.get("full_name") or extra.get("name") or "Delegate",
            reg_id=reg.get("id") or extra.get("reg_id") or "",
            wa_number=WHATSAPP_NUMBER,
            committee_preference=reg.get("committee_preference"),
            portfolio_preference=reg.get("portfolio_preference"),
            portfolio_preference_alt=reg.get("portfolio_preference_alt"),
            committee_preference_2=reg.get("committee_preference_2"),
            portfolio_preference_2=reg.get("portfolio_preference_2"),
            allotted_committee=reg.get("allotted_committee"),
            allotted_portfolio=reg.get("allotted_portfolio"),
            event_dates=EVENT_DATES,
            venue=EVENT_VENUE,
        )
        _send_email(
            to_email,
            reg.get("full_name") or "",
            subject,
            html_body,
            text_body,
            background_tasks,
            kind,
            reg.get("id"),
        )
    except Exception as exc:
        logging.getLogger(__name__).error("Email render/send failed (%s): %s", kind, exc)


class PaymentScreenshotProof(BaseModel):
    """Cloudinary HTTPS URL for the mandatory payment screenshot."""
    screenshot_url: str = Field(min_length=8, max_length=500)

    @field_validator("screenshot_url")
    @classmethod
    def _cloudinary_https_only(cls, value: str) -> str:
        """Screenshots are uploaded to Cloudinary; only secure Cloudinary links are accepted."""
        value = (value or "").strip()
        if not value:
            raise ValueError("Payment screenshot is required.")
        parsed = urlparse(value)
        if (
            parsed.scheme != "https"
            or parsed.hostname != "res.cloudinary.com"
            or parsed.username
            or parsed.password
        ):
            raise ValueError("screenshot_url must be a secure Cloudinary link")
        return value


class PaymentSubmit(PaymentScreenshotProof):
    """Delegate submits a mandatory payment screenshot."""


class PaymentAdminAction(BaseModel):
    """Admin verify/reject action."""
    reason: Optional[str] = Field(default=None, max_length=500)


class PaymentManualScreenshot(PaymentScreenshotProof):
    """Admin manually adds a screenshot for a delegate who paid later."""


class EmailTestRequest(BaseModel):
    """Test email request."""
    to: EmailStr


class EmailResendRequest(BaseModel):
    """Resend email request."""
    type: str


def _cloudinary_cleanup_credentials() -> Optional[tuple[str, str, str]]:
    """Cloudinary API credentials for best-effort cleanup of replaced/deleted screenshots."""
    cloud = _env("CLOUDINARY_CLOUD_NAME")
    api_key = _env("CLOUDINARY_API_KEY")
    api_secret = _env("CLOUDINARY_API_SECRET")
    if cloud and api_key and api_secret:
        return cloud, api_key, api_secret
    return None


def _cloudinary_public_id(screenshot_url: Optional[str], cloud_name: str) -> Optional[str]:
    """Extract the Cloudinary public_id from one of our uploaded secure URLs."""
    if not screenshot_url or not cloud_name:
        return None
    try:
        parsed = urlparse(screenshot_url)
    except ValueError:
        return None
    if parsed.scheme != "https" or parsed.hostname != "res.cloudinary.com":
        return None
    segments = [unquote(part) for part in parsed.path.split("/") if part]
    if (
        len(segments) < 5
        or segments[0] != cloud_name
        or segments[1] != "image"
        or segments[2] != "upload"
    ):
        return None
    tail = segments[3:]
    version_index = next(
        (index for index, part in enumerate(tail) if re.fullmatch(r"v\d+", part)),
        None,
    )
    if version_index is None:
        return None
    tail = tail[version_index + 1:]
    if not tail:
        return None
    public_id = "/".join(tail)
    public_id = re.sub(r"\.(?:jpe?g|png|webp)$", "", public_id, flags=re.IGNORECASE)
    return public_id or None


def _destroy_cloudinary_asset(screenshot_url: Optional[str]) -> bool:
    """Delete an uploaded payment screenshot from Cloudinary (best effort)."""
    credentials = _cloudinary_cleanup_credentials()
    if not credentials or not screenshot_url:
        return False
    cloud, api_key, api_secret = credentials
    public_id = _cloudinary_public_id(screenshot_url, cloud)
    if not public_id:
        return False
    timestamp = int(time.time())
    signature = hashlib.sha1(
        f"public_id={public_id}&timestamp={timestamp}{api_secret}".encode("utf-8")
    ).hexdigest()
    body = urlencode({
        "public_id": public_id,
        "timestamp": timestamp,
        "api_key": api_key,
        "signature": signature,
    }).encode("utf-8")
    request = urllib.request.Request(
        f"https://api.cloudinary.com/v1_1/{cloud}/image/destroy",
        data=body,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            payload = json.loads(response.read().decode("utf-8") or "{}")
    except Exception as exc:
        logger.warning("Cloudinary screenshot cleanup failed: %s", type(exc).__name__)
        return False
    result = payload.get("result")
    if result not in ("ok", "not found"):
        logger.warning("Cloudinary screenshot cleanup returned unexpected result: %r", result)
        return False
    return result == "ok"


async def _delete_cloudinary_proof(screenshot_url: Optional[str]) -> bool:
    """Best-effort cleanup that never blocks or fails the admin/delegate action."""
    if not screenshot_url:
        return False
    try:
        return await asyncio.to_thread(_destroy_cloudinary_asset, screenshot_url)
    except Exception as exc:
        logger.warning("Cloudinary screenshot cleanup failed: %s", type(exc).__name__)
        return False


@api_router.post("/registrations/{reg_id}/payment")
async def submit_payment(reg_id: str, input: PaymentSubmit, background_tasks: BackgroundTasks):
    """Delegate submits mandatory payment screenshot URL. Sets pending_verification."""
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.get("payment_status") in ("verified", "paid"):
        raise HTTPException(status_code=400, detail="Payment already verified")
    now = datetime.now(timezone.utc)
    old_screenshot_url = reg.get("payment_screenshot_url")
    await _store_payment_proof(reg_id, input.screenshot_url, now)
    if old_screenshot_url and old_screenshot_url != input.screenshot_url:
        background_tasks.add_task(_delete_cloudinary_proof, old_screenshot_url)
    # No email is sent on payment submission (only the two automatic emails are used).
    return {
        "status": "success",
        "message": "Payment submitted for verification. We'll review within 24 hours.",
        "screenshot_url": input.screenshot_url,
    }


async def _store_payment_proof(reg_id: str, screenshot_url: str, now: datetime) -> None:
    await db.registrations.update_one(
        {"id": reg_id},
        {"$set": {
            "payment_status": "pending_verification",
            "payment_screenshot_url": screenshot_url,
            "payment_submitted_at": now.isoformat(),
            "reject_reason": None,
            "fully_registered": False,
        }},
    )


@api_router.get("/admin/payments")
async def admin_list_payments(request: Request, status: Optional[str] = None):
    """Admin: list all registrations with payment info, optionally filtered by payment_status."""
    require_admin(request)
    query = {}
    if status:
        query["payment_status"] = status
    regs = await db.registrations.find(query, {"_id": 0}).sort("created_at", -1).to_list(2000)
    for r in regs:
        if isinstance(r.get("created_at"), str):
            r["created_at"] = datetime.fromisoformat(r["created_at"])
        if isinstance(r.get("payment_submitted_at"), str):
            r["payment_submitted_at"] = datetime.fromisoformat(r["payment_submitted_at"])
        if isinstance(r.get("verified_at"), str):
            r["verified_at"] = datetime.fromisoformat(r["verified_at"])
        r.setdefault("allotted_committee", None)
        r.setdefault("allotted_portfolio", None)
        r.setdefault("allotment_status", "none")
        r.setdefault("allotted_at", None)
        r.setdefault("allotted_by", None)
        r.setdefault("allotment_note", None)
        r["fully_registered"] = _compute_fully_registered(
            r.get("payment_status"), r.get("allotment_status")
        )
        r.setdefault("previous_mun_experience", None)
        if isinstance(r.get("allotted_at"), str):
            r["allotted_at"] = datetime.fromisoformat(r["allotted_at"])
    return regs


@api_router.post("/admin/payments/{reg_id}/verify")
async def admin_verify_payment(reg_id: str, input: PaymentAdminAction, request: Request, background_tasks: BackgroundTasks):
    """Admin marks a registration payment as verified."""
    require_admin(request)
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.get("payment_status") == "verified":
        raise HTTPException(status_code=400, detail="Payment already verified")
    now = datetime.now(timezone.utc)
    await db.registrations.update_one(
        {"id": reg_id},
        {"$set": {
            "payment_status": "verified",
            "verified_at": now.isoformat(),
            "verified_by": "admin",
            "fully_registered": reg.get("allotment_status") == "allotted",
        }},
    )
    # No email is sent when a payment is verified (only the two automatic emails are used).
    return {"status": "success", "message": f"Payment for {reg_id} verified."}


@api_router.post("/admin/payments/{reg_id}/record-screenshot")
async def admin_record_manual_screenshot(
    reg_id: str, input: PaymentManualScreenshot, request: Request, background_tasks: BackgroundTasks
):
    """Admin manually adds a payment screenshot for a delegate who paid later; marks payment verified."""
    require_admin(request)
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.get("payment_status") == "verified":
        raise HTTPException(status_code=400, detail="Payment already verified")
    now = datetime.now(timezone.utc)
    old_screenshot_url = reg.get("payment_screenshot_url")
    update_fields = {
        "payment_status": "verified",
        "payment_screenshot_url": input.screenshot_url,
        "payment_submitted_at": now.isoformat(),
        "verified_at": now.isoformat(),
        "verified_by": "admin",
        "reject_reason": None,
        "fully_registered": reg.get("allotment_status") == "allotted",
    }
    await db.registrations.update_one({"id": reg_id}, {"$set": update_fields})
    if old_screenshot_url and old_screenshot_url != input.screenshot_url:
        background_tasks.add_task(_delete_cloudinary_proof, old_screenshot_url)
    # No email is sent on manual payment verification (only the two automatic emails are used).
    return {
        "status": "success",
        "message": f"Payment screenshot added and payment for {reg_id} marked verified.",
        "screenshot_url": input.screenshot_url,
    }


@api_router.post("/admin/payments/{reg_id}/reject")
async def admin_reject_payment(reg_id: str, input: PaymentAdminAction, request: Request):
    """Admin rejects a registration payment with a reason."""
    require_admin(request)
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    now = datetime.now(timezone.utc)
    update_fields = {
        "payment_status": "rejected",
        "reject_reason": input.reason or "Payment rejected by admin",
        "verified_at": now.isoformat(),
        "verified_by": "admin",
        "fully_registered": False,
    }
    # A rejected payment can no longer hold a seat, so release any allotment.
    if reg.get("allotment_status") == "allotted":
        update_fields.update({
            "allotted_committee": None,
            "allotted_portfolio": None,
            "allotment_slot": None,
            "allotment_status": "none",
            "allotted_at": None,
            "allotted_by": None,
            "allotment_note": None,
        })
    await db.registrations.update_one({"id": reg_id}, {"$set": update_fields})
    # No email is sent when a payment is rejected (only the two automatic emails are used).
    return {"status": "success", "message": f"Payment for {reg_id} rejected."}


# ---------------- Allotment system (Phase 1) ----------------

ALLOTMENT_QUEUE_STATUSES = ("awaiting", "allotted", "all")


class AllotmentRequest(BaseModel):
    """Admin assigns a portfolio to a fully paid registration."""
    committee: str = Field(min_length=1, max_length=120)
    portfolio: str = Field(min_length=1, max_length=120)
    note: Optional[str] = Field(default=None, max_length=1000)


def _compute_fully_registered(payment_status: Optional[str], allotment_status: Optional[str]) -> bool:
    return payment_status == "verified" and allotment_status == "allotted"


def _as_datetime(value) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value
    if isinstance(value, str) and value:
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return None


def _preference_pairs(reg: dict) -> list[tuple[str, Optional[str], Optional[str]]]:
    """The delegate's three preferences as (label, committee, portfolio)."""
    return [
        ("1st", reg.get("committee_preference"), reg.get("portfolio_preference")),
        ("2nd", reg.get("committee_preference"), reg.get("portfolio_preference_alt")),
        ("3rd", reg.get("committee_preference_2"), reg.get("portfolio_preference_2")),
    ]


async def _allotted_counts() -> dict[tuple[str, str], int]:
    """How many registrations currently hold each (committee, portfolio)."""
    counts: dict[tuple[str, str], int] = {}
    cursor = db.registrations.aggregate([
        {"$match": {"allotment_status": "allotted"}},
        {"$group": {
            "_id": {"committee": "$allotted_committee", "portfolio": "$allotted_portfolio"},
            "count": {"$sum": 1},
        }},
    ])
    async for row in cursor:
        key = (row["_id"].get("committee"), row["_id"].get("portfolio"))
        if key[0] and key[1]:
            counts[key] = int(row.get("count", 0))
    return counts


async def _used_allotment_slots(committee: str, portfolio: str) -> set[int]:
    """Slot numbers already claimed in one portfolio (used for the atomic guard)."""
    used: set[int] = set()
    cursor = db.registrations.find(
        {"allotment_status": "allotted",
         "allotted_committee": committee,
         "allotted_portfolio": portfolio},
        {"_id": 0, "allotment_slot": 1},
    )
    async for row in cursor:
        slot = row.get("allotment_slot")
        if isinstance(slot, int):
            used.add(slot)
    return used


def send_allotment_email(background_tasks, reg: dict) -> None:
    """Send the allotment confirmation email (one of the two automatic emails)."""
    _send_templated_email("allotment_confirmed", reg.get("email", ""), background_tasks, reg)


@api_router.get("/admin/allotment/queue")
async def admin_allotment_queue(
    request: Request,
    status: str = Query("awaiting"),
    committee: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
):
    """Paid registrations in allotment order (first verified = first priority)."""
    require_admin(request)
    status = (status or "awaiting").strip().lower()
    if status not in ALLOTMENT_QUEUE_STATUSES:
        raise HTTPException(status_code=400, detail="status must be awaiting, allotted or all")

    query: dict = {"payment_status": "verified"}
    if status == "awaiting":
        query["allotment_status"] = {"$ne": "allotted"}
    elif status == "allotted":
        query["allotment_status"] = "allotted"

    and_clauses = []
    if committee and committee.strip():
        committee = committee.strip()
        and_clauses.append({"$or": [
            {"committee_preference": committee},
            {"committee_preference_2": committee},
            {"allotted_committee": committee},
        ]})
    if q and q.strip():
        rx = re.escape(q.strip())
        and_clauses.append({"$or": [
            {"full_name": {"$regex": rx, "$options": "i"}},
            {"email": {"$regex": rx, "$options": "i"}},
            {"phone": {"$regex": rx, "$options": "i"}},
            {"institution": {"$regex": rx, "$options": "i"}},
            {"id": {"$regex": rx, "$options": "i"}},
        ]})
    if and_clauses:
        query["$and"] = and_clauses

    regs = await db.registrations.find(query, {"_id": 0}).to_list(20000)

    pf_map: dict[tuple[str, str], dict] = {}
    for doc in await db.portfolios.find({"active": True}, {"_id": 0}).to_list(5000):
        c, p = doc.get("committee"), doc.get("name")
        if c and p:
            pf_map[(c, p.strip())] = doc
    counts = await _allotted_counts()

    def availability(committee_name, portfolio_name, held):
        committee_name = (committee_name or "").strip()
        portfolio_name = (portfolio_name or "").strip()
        base = {
            "committee": committee_name or None,
            "portfolio": portfolio_name or None,
            "slots": 0,
            "allotted_count": 0,
            "remaining": 0,
            "status": "missing",
            "available": False,
            "held_by_this": held,
        }
        if not committee_name or not portfolio_name:
            return base
        doc = pf_map.get((committee_name, portfolio_name))
        if not doc:
            return base
        slots = int(doc.get("slots") or 1)
        allotted = counts.get((committee_name, portfolio_name), 0)
        remaining = max(0, slots - allotted)
        pf_status = doc.get("status", "available")
        return {
            "committee": committee_name,
            "portfolio": portfolio_name,
            "slots": slots,
            "allotted_count": allotted,
            "remaining": remaining,
            "status": pf_status,
            "available": pf_status in ("available", "reserved") and (remaining > 0 or held),
            "held_by_this": held,
        }

    rows = []
    for reg in regs:
        held_committee = reg.get("allotted_committee")
        held_portfolio = reg.get("allotted_portfolio")
        is_allotted = reg.get("allotment_status") == "allotted"
        preferences = []
        for label, c, p in _preference_pairs(reg):
            held = bool(
                is_allotted
                and (c or "").strip() == (held_committee or "").strip()
                and (p or "").strip() == (held_portfolio or "").strip()
            )
            item = availability(c, p, held)
            item["preference"] = label
            preferences.append(item)
        rows.append({
            "id": reg.get("id"),
            "full_name": reg.get("full_name"),
            "email": reg.get("email"),
            "phone": reg.get("phone"),
            "institution": reg.get("institution"),
            "referred_by": reg.get("referred_by"),
            "previous_mun_experience": reg.get("previous_mun_experience"),
            "waitlist": bool(reg.get("waitlist")),
            "payment_status": reg.get("payment_status"),
            "verified_at": reg.get("verified_at"),
            "committee_preference": reg.get("committee_preference"),
            "portfolio_preference": reg.get("portfolio_preference"),
            "portfolio_preference_alt": reg.get("portfolio_preference_alt"),
            "committee_preference_2": reg.get("committee_preference_2"),
            "portfolio_preference_2": reg.get("portfolio_preference_2"),
            "allotted_committee": held_committee,
            "allotted_portfolio": held_portfolio,
            "allotment_slot": reg.get("allotment_slot"),
            "allotment_status": reg.get("allotment_status") or "none",
            "allotted_at": reg.get("allotted_at"),
            "allotment_note": reg.get("allotment_note"),
            "fully_registered": _compute_fully_registered(
                reg.get("payment_status"), reg.get("allotment_status")
            ),
            "preferences": preferences,
        })

    def sort_key(row):
        dt = _as_datetime(row.get("verified_at"))
        return (0, dt.timestamp()) if dt else (1, 0)

    rows.sort(key=sort_key)
    return {"status": status, "committee": committee, "count": len(rows), "registrations": rows}


@api_router.get("/admin/allotment/availability")
async def admin_allotment_availability(request: Request, committee: Optional[str] = Query(None)):
    """Live slot availability for every active portfolio (optionally one committee)."""
    require_admin(request)
    committee = (committee or "").strip() or None
    query: dict = {"active": True}
    if committee:
        query["committee"] = committee
    docs = await db.portfolios.find(query, {"_id": 0}).sort(
        [("committee", ASCENDING), ("order", ASCENDING)]
    ).to_list(5000)
    counts = await _allotted_counts()

    portfolios = []
    for doc in docs:
        c, p = doc.get("committee"), (doc.get("name") or "").strip()
        slots = int(doc.get("slots") or 1)
        allotted = counts.get((c, p), 0)
        portfolios.append({
            "id": doc.get("id"),
            "committee": c,
            "group": doc.get("group"),
            "name": doc.get("name"),
            "slots": slots,
            "allotted_count": allotted,
            "remaining": max(0, slots - allotted),
            "status": doc.get("status", "available"),
            "active": bool(doc.get("active", True)),
            "order": doc.get("order"),
        })
    return {"committee": committee, "count": len(portfolios), "portfolios": portfolios}


@api_router.get("/admin/allotment/stats")
async def admin_allotment_stats(request: Request):
    """Dashboard counters for the allotment workflow."""
    require_admin(request)
    registered = await db.registrations.count_documents({})
    payment_verified = await db.registrations.count_documents({"payment_status": "verified"})
    allotted = await db.registrations.count_documents({"allotment_status": "allotted"})
    awaiting = await db.registrations.count_documents({
        "payment_status": "verified", "allotment_status": {"$ne": "allotted"},
    })
    waitlisted = await db.registrations.count_documents({"waitlist": True})

    totals: dict[str, int] = {}
    async for row in db.portfolios.aggregate([
        {"$match": {"active": True}},
        {"$group": {"_id": "$committee", "slots": {"$sum": {"$ifNull": ["$slots", 1]}}}},
    ]):
        if row["_id"]:
            totals[row["_id"]] = int(row.get("slots", 0))

    used: dict[str, int] = {}
    async for row in db.registrations.aggregate([
        {"$match": {"allotment_status": "allotted"}},
        {"$group": {"_id": "$allotted_committee", "count": {"$sum": 1}}},
    ]):
        if row["_id"]:
            used[row["_id"]] = int(row.get("count", 0))

    committees = []
    for name in sorted(set(totals) | set(used)):
        total = totals.get(name, 0)
        taken = used.get(name, 0)
        committees.append({
            "committee": name,
            "allotted": taken,
            "total_slots": total,
            "remaining": max(0, total - taken),
        })

    return {
        "registered": registered,
        "payment_verified": payment_verified,
        "allotted": allotted,
        "awaiting": awaiting,
        "waitlisted": waitlisted,
        "committees": committees,
    }


@api_router.post("/admin/allotment/{reg_id}")
async def admin_allot(reg_id: str, input: AllotmentRequest, request: Request, background_tasks: BackgroundTasks):
    """Assign (or change) a registration's portfolio, never exceeding capacity."""
    require_admin(request)
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.get("payment_status") != "verified":
        raise HTTPException(status_code=400, detail="Payment must be verified before a portfolio can be allotted.")

    committee = input.committee.strip()
    portfolio = input.portfolio.strip()
    pf = await db.portfolios.find_one({"committee": committee, "name": portfolio}, {"_id": 0})
    if not pf:
        raise HTTPException(status_code=400, detail="Portfolio not found in this committee.")
    if not pf.get("active", True):
        raise HTTPException(status_code=400, detail="This portfolio is inactive.")
    pf_status = pf.get("status") or "available"
    if pf_status not in ("available", "reserved"):
        raise HTTPException(status_code=400, detail=f"This portfolio is {pf_status} and cannot be allotted.")

    slots = int(pf.get("slots") or 1)
    already_held = (
        reg.get("allotment_status") == "allotted"
        and (reg.get("allotted_committee") or "").strip() == committee
        and (reg.get("allotted_portfolio") or "").strip() == portfolio
    )
    note = (input.note or "").strip() or None
    now = datetime.now(timezone.utc).isoformat()

    if already_held:
        await db.registrations.update_one(
            {"id": reg_id},
            {"$set": {"allotment_note": note, "waitlist": False, "fully_registered": True}},
        )
    else:
        used = await _used_allotment_slots(committee, portfolio)
        held_now = (await _allotted_counts()).get((committee, portfolio), 0)
        free_slots = [slot for slot in range(1, slots + 1) if slot not in used]
        if held_now >= slots or not free_slots:
            raise HTTPException(status_code=400, detail="No slots remaining in this portfolio.")

        assigned = False
        for slot in free_slots:
            try:
                result = await db.registrations.update_one(
                    {"id": reg_id, "payment_status": "verified"},
                    {"$set": {
                        "allotted_committee": committee,
                        "allotted_portfolio": portfolio,
                        "allotment_slot": slot,
                        "allotment_status": "allotted",
                        "allotted_at": now,
                        "allotted_by": "admin",
                        "allotment_note": note,
                        "waitlist": False,
                        "fully_registered": True,
                    }},
                )
            except DuplicateKeyError:
                continue
            if result.matched_count:
                assigned = True
                break
        if not assigned:
            raise HTTPException(status_code=400, detail="No slots remaining in this portfolio.")

    updated = await db.registrations.find_one({"id": reg_id}, {"_id": 0}) or reg
    send_allotment_email(background_tasks, updated)
    return {
        "status": "success",
        "registration_id": reg_id,
        "changed": not already_held,
        "allotted_committee": updated.get("allotted_committee"),
        "allotted_portfolio": updated.get("allotted_portfolio"),
        "allotment_status": updated.get("allotment_status", "allotted"),
        "fully_registered": _compute_fully_registered(
            updated.get("payment_status"), updated.get("allotment_status")
        ),
    }


@api_router.delete("/admin/allotment/{reg_id}")
async def admin_revoke_allotment(reg_id: str, request: Request, background_tasks: BackgroundTasks):
    """Revoke a registration's allotment and free its slot."""
    require_admin(request)
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.get("allotment_status") != "allotted":
        raise HTTPException(status_code=400, detail="This registration has no allotment to revoke.")

    await db.registrations.update_one(
        {"id": reg_id},
        {"$set": {
            "allotted_committee": None,
            "allotted_portfolio": None,
            "allotment_slot": None,
            "allotment_status": "none",
            "allotted_at": None,
            "allotted_by": None,
            "allotment_note": None,
            "fully_registered": False,
        }},
    )
    # No email is sent when an allotment is revoked (only the two automatic emails are used).
    return {
        "status": "success",
        "registration_id": reg_id,
        "allotment_status": "none",
        "fully_registered": False,
    }


@api_router.post("/admin/email/test")
async def admin_email_test(input: EmailTestRequest, request: Request):
    """Send a test email synchronously and return the real result."""
    require_admin(request)
    if not _email_configured():
        if EMAIL_PROVIDER == "brevo":
            detail = "Email is not configured (EMAIL_API_KEY / MAIL_FROM_EMAIL missing)"
        else:
            detail = "Email is not configured (SMTP_USER/SMTP_PASSWORD missing)"
        raise HTTPException(status_code=400, detail=detail)
    subject, html_body, text_body = render_email(
        "registration_received",
        site_url=SITE_URL,
        name="Test User",
        reg_id="TEST-000",
        wa_number=WHATSAPP_NUMBER,
        committee_preference="United Nations Security Council",
        portfolio_preference="India",
        portfolio_preference_alt="France",
        committee_preference_2="Lok Sabha",
        portfolio_preference_2="Rahul Gandhi",
        event_dates=EVENT_DATES,
        venue=EVENT_VENUE,
    )
    result = await asyncio.to_thread(_send_email_now, input.to, "Test User", subject, html_body, text_body)
    try:
        await db.email_log.insert_one({
            "id": str(uuid.uuid4()),
            "to": (input.to or "").strip().lower(),
            "type": "registration_received",
            "reg_id": "TEST-000",
            "provider": EMAIL_PROVIDER,
            "status": "sent" if result["success"] else "failed",
            "message_id": result["message_id"],
            "provider_response": result["response"],
            "error": result["error"],
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    except Exception as exc:
        logging.getLogger(__name__).error("Failed to log test email: %s", exc)
    return {
        "status": "sent" if result["success"] else "failed",
        "message": f"Test email {'sent' if result['success'] else 'failed'} to {input.to}",
        "message_id": result["message_id"],
        "error": result["error"],
    }


@api_router.post("/admin/registrations/{reg_id}/resend")
async def admin_resend_email(reg_id: str, input: EmailResendRequest, request: Request, background_tasks: BackgroundTasks):
    """Resend a specific email type for a registration."""
    require_admin(request)
    if input.type not in ALLOWED_EMAIL_KINDS:
        raise HTTPException(status_code=400, detail="Invalid email type")
    reg = await db.registrations.find_one({"id": reg_id}, {"_id": 0})
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    _send_templated_email(input.type, reg.get("email", ""), background_tasks, reg)
    return {"status": "queued", "message": f"Email '{input.type}' queued for {reg_id}"}


@api_router.get("/admin/email-log")
async def admin_email_log(request: Request, limit: int = Query(100, ge=1, le=1000), status: Optional[str] = None):
    """List latest email log entries, newest first. Optional ?status=sent|failed|skipped_limit."""
    require_admin(request)
    query: dict = {}
    if status:
        query["status"] = status
    logs = await db.email_log.find(query, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    return {"logs": logs}


class EmailBroadcast(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    body_html: str = Field(min_length=1)
    audience: str = Field(default="all")
    dry_run: bool = False


_ALLOWED_AUDIENCES = {"all", "verified", "allotted", "unpaid"}


def _audience_query(audience: str) -> dict:
    audience = (audience or "all").strip().lower()
    if audience.startswith("committee:"):
        name = audience.split(":", 1)[1].strip()
        return {"committee_preference": {"$regex": "^" + re.escape(name) + "$", "$options": "i"}, "payment_status": "verified"}
    if audience == "verified":
        return {"payment_status": "verified"}
    if audience == "allotted":
        return {"allotment_status": "allotted", "payment_status": "verified"}
    if audience == "unpaid":
        return {"payment_status": "unpaid"}
    return {}


async def _broadcast_sender(recipients: list[dict], subject: str, body_html: str):
    """Send one email per second to recipients (runs as a single background task)."""
    text_body = re.sub("<[^>]+>", " ", body_html)
    text_body = re.sub(r"\s+", " ", text_body).strip()
    sent = 0
    for reg in recipients:
        if EMAIL_DAILY_LIMIT and await _today_sent_count() >= EMAIL_DAILY_LIMIT:
            logger = logging.getLogger(__name__)
            logger.warning("Broadcast stopped (daily limit reached) after %d sends", sent)
            break
        to_email = (reg.get("email") or "").strip().lower()
        if not to_email:
            continue
        result = await asyncio.to_thread(
            _send_email_now, to_email, reg.get("full_name", ""), subject, body_html, text_body
        )
        try:
            await db.email_log.insert_one({
                "id": str(uuid.uuid4()),
                "to": to_email,
                "type": "broadcast",
                "reg_id": reg.get("id"),
                "provider": EMAIL_PROVIDER,
                "status": "sent" if result["success"] else "failed",
                "message_id": result["message_id"],
                "provider_response": result["response"],
                "error": result["error"],
                "created_at": datetime.now(timezone.utc).isoformat(),
            })
        except Exception:
            pass
        if result["success"]:
            sent += 1
        await asyncio.sleep(1)
    logger = logging.getLogger(__name__)
    logger.info("Broadcast complete: %d of %d sent", sent, len(recipients))


@api_router.post("/admin/email/broadcast")
async def admin_broadcast(
    request: Request,
    input: EmailBroadcast,
    background_tasks: BackgroundTasks,
):
    """Send a one-off broadcast email. dry_run returns recipient count only."""
    require_admin(request)
    audience = (input.audience or "all").strip().lower()
    if audience not in _ALLOWED_AUDIENCES and not audience.startswith("committee:"):
        raise HTTPException(status_code=400, detail="Invalid audience")

    query = _audience_query(audience)
    regs = await db.registrations.find(query, {"_id": 0}).sort("created_at", ASCENDING).to_list(20000)

    if input.dry_run:
        return {
            "status": "dry_run",
            "audience": audience,
            "count": len(regs),
            "recipients": [r.get("email") for r in regs if r.get("email")][:50],
        }

    background_tasks.add_task(
        _broadcast_sender,
        regs,
        input.subject,
        input.body_html,
    )
    return {
        "status": "queued",
        "audience": audience,
        "count": len(regs),
        "message": f"Broadcast queued for {len(regs)} recipient(s) (1 email/second).",
    }


@api_router.get("/admin/registrations.csv")
async def admin_export_registrations_csv(request: Request):
    """Admin: export all registrations as CSV including payment fields."""
    require_admin(request)
    regs = await db.registrations.find({}, {"_id": 0}).sort("created_at", -1).to_list(20000)
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow([
        "id", "created_at", "full_name", "email", "phone", "guardian_name", "guardian_phone",
        "institution", "referred_by", "committee_preference", "portfolio_preference",
        "portfolio_preference_alt", "committee_preference_2", "portfolio_preference_2",
        "discount_code", "discount_applied", "fee_due", "amount_due", "is_kva",
        "payment_status", "utr", "payment_screenshot_url",
        "payment_submitted_at", "verified_at", "verified_by", "reject_reason", "waitlist",
        "allotted_committee", "allotted_portfolio", "allotment_status", "allotted_at",
        "allotted_by", "allotment_note", "fully_registered",
        "previous_mun_experience", "agreed_to_terms", "terms_accepted_at", "fee_phase",
    ])
    for r in regs:
        writer.writerow([
            r.get("id", ""),
            r.get("created_at", ""),
            r.get("full_name", ""),
            r.get("email", ""),
            r.get("phone", ""),
            r.get("guardian_name", ""),
            r.get("guardian_phone", ""),
            r.get("institution", ""),
            r.get("referred_by", ""),
            r.get("committee_preference", ""),
            r.get("portfolio_preference", ""),
            r.get("portfolio_preference_alt", ""),
            r.get("committee_preference_2", ""),
            r.get("portfolio_preference_2", ""),
            r.get("discount_code", ""),
            r.get("discount_applied", 0),
            r.get("fee_due", 0),
            r.get("amount_due", 0),
            r.get("is_kva", False),
            r.get("payment_status", ""),
            r.get("utr", ""),
            r.get("payment_screenshot_url", ""),
            r.get("payment_submitted_at", ""),
            r.get("verified_at", ""),
            r.get("verified_by", ""),
            r.get("reject_reason", ""),
            r.get("waitlist", False),
            r.get("allotted_committee", ""),
            r.get("allotted_portfolio", ""),
            r.get("allotment_status", "none"),
            r.get("allotted_at", ""),
            r.get("allotted_by", ""),
            r.get("allotment_note", ""),
            _compute_fully_registered(r.get("payment_status"), r.get("allotment_status")),
            r.get("previous_mun_experience", ""),
            r.get("agreed_to_terms", False),
            r.get("terms_accepted_at", ""),
            r.get("fee_phase", ""),
        ])
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="registrations.csv"'},
    )


@api_router.get("/admin/registrations.xlsx")
async def admin_export_registrations_excel(request: Request):
    """Admin: download a multi-sheet Excel workbook (summary, registrations, allotments/attendance, CAs)."""
    require_admin(request)
    regs = await db.registrations.find({}, {"_id": 0}).sort("created_at", -1).to_list(20000)
    ambassadors = await db.campus_ambassadors.find({}, {"_id": 0}).sort("created_at", -1).to_list(20000)
    portfolios = await db.portfolios.find({}, {"_id": 0}).to_list(2000)
    content = build_admin_workbook(
        regs,
        ambassadors,
        portfolios,
        event_dates=EVENT_DATES,
        event_venue=EVENT_VENUE,
    )
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="kvamun-2027-master-export.xlsx"'},
    )


# ---------------- Status Lookup (Phase 4) ----------------

class StatusLookup(BaseModel):
    email: EmailStr
    registration_id: str = Field(min_length=1, max_length=100)


def _check_rate_limit(ip: str) -> bool:
    """Simple in-memory rate limiter: 10 requests/min per IP."""
    now = time.time()
    window = now - 60
    timestamps = _status_lookup_limiter.get(ip, [])
    timestamps = [t for t in timestamps if t > window]
    if len(timestamps) >= 10:
        return False
    timestamps.append(now)
    _status_lookup_limiter[ip] = timestamps
    return True


@api_router.post("/status/lookup")
async def status_lookup(input: StatusLookup, request: Request):
    """Public status lookup: delegate enters email + registration ID to see status."""
    client_ip = request.client.host if request.client else "unknown"
    if not _check_rate_limit(client_ip):
        raise HTTPException(status_code=429, detail="Too many requests. Please try again later.")
    reg = await db.registrations.find_one(
        {"id": input.registration_id.strip(), "email": input.email.strip().lower()}, {"_id": 0}
    )
    if not reg:
        raise HTTPException(status_code=404, detail="No registration found with that email and ID.")
    return {
        "registration_id": reg.get("id"),
        "full_name": reg.get("full_name"),
        "email": reg.get("email"),
        "committee_preference": reg.get("committee_preference"),
        "portfolio_preference": reg.get("portfolio_preference"),
        "portfolio_preference_alt": reg.get("portfolio_preference_alt"),
        "committee_preference_2": reg.get("committee_preference_2"),
        "portfolio_preference_2": reg.get("portfolio_preference_2"),
        "fee_due": reg.get("fee_due", reg.get("amount_due", BASE_FEE)),
        "amount_due": reg.get("amount_due", reg.get("fee_due", BASE_FEE)),
        "fee_phase": reg.get("fee_phase"),
        "payment_status": reg.get("payment_status", "unpaid"),
        "utr": reg.get("utr"),
        "payment_screenshot_url": reg.get("payment_screenshot_url"),
        "payment_submitted_at": reg.get("payment_submitted_at"),
        "verified_at": reg.get("verified_at"),
        "reject_reason": reg.get("reject_reason"),
        "allotted_committee": reg.get("allotted_committee"),
        "allotted_portfolio": reg.get("allotted_portfolio"),
        "allotment_status": reg.get("allotment_status") or "none",
        "allotted_at": reg.get("allotted_at"),
        "allotment_note": reg.get("allotment_note"),
        "fully_registered": _compute_fully_registered(
            reg.get("payment_status"), reg.get("allotment_status")
        ),
        "previous_mun_experience": reg.get("previous_mun_experience"),
        "created_at": reg.get("created_at"),
    }


@api_router.get("/registrations", response_model=List[Registration])
async def list_registrations(request: Request, limit: int = Query(50, ge=1, le=5000)):
    require_admin(request)
    regs = await db.registrations.find({}, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    for r in regs:
        if isinstance(r.get("created_at"), str):
            r["created_at"] = datetime.fromisoformat(r["created_at"])
    return regs


@api_router.delete("/registrations/{registration_id}")
async def delete_registration(
    registration_id: str, request: Request, background_tasks: BackgroundTasks
):
    """Delete a registration and free up storage, including its Cloudinary screenshot."""
    require_admin(request)
    reg = await db.registrations.find_one(
        {"id": registration_id}, {"_id": 0, "payment_screenshot_url": 1}
    )
    if not reg:
        raise HTTPException(status_code=404, detail="Registration not found")
    result = await db.registrations.delete_one({"id": registration_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.get("payment_screenshot_url"):
        background_tasks.add_task(_delete_cloudinary_proof, reg.get("payment_screenshot_url"))
    return {"deleted": True, "id": registration_id}


# ---------------- Admin protection ----------------

def require_admin(request: Request, key: Optional[str] = None) -> None:
    provided = key or request.headers.get("x-admin-key", "")
    if not ADMIN_KEY or not hmac.compare_digest(provided.encode(), ADMIN_KEY.encode()):
        raise HTTPException(status_code=403, detail="Admin access only")


# ---------------- Portfolio administration ----------------

PORTFOLIO_CSV_FIELDS = ("committee", "group", "name", "slots", "active")


async def _next_portfolio_order() -> int:
    last = await db.portfolios.find_one({}, {"order": 1}, sort=[("order", DESCENDING)])
    return int(last.get("order", -1)) + 1 if last else 0


def _parse_portfolio_bool(value) -> bool:
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in {"1", "true", "yes", "y", "active", "on"}:
        return True
    if text in {"0", "false", "no", "n", "inactive", "off"}:
        return False
    raise ValueError("active must be true or false")


def _portfolio_row_from_raw(raw: dict) -> PortfolioBulkRow:
    data = {key: value for key, value in raw.items() if value is not None}
    for key in ("committee", "group", "name"):
        if isinstance(data.get(key), str):
            data[key] = data[key].strip()
    slots = data.get("slots")
    if slots is None or str(slots).strip() == "":
        data["slots"] = 1
    else:
        try:
            data["slots"] = int(str(slots).strip())
        except (TypeError, ValueError):
            raise ValueError("slots must be a whole number")
    active = data.get("active")
    if active is None or str(active).strip() == "":
        data.pop("active", None)
    else:
        data["active"] = _parse_portfolio_bool(active)
    status = data.get("status")
    if status is None or str(status).strip() == "":
        data.pop("status", None)
    else:
        data["status"] = str(status).strip().lower()
    return PortfolioBulkRow(**data)


def _validation_message(exc: ValidationError) -> str:
    error = exc.errors()[0]
    location = ".".join(str(part) for part in error.get("loc", []) if part != "__root__")
    message = error.get("msg", "invalid value")
    return f"{location}: {message}" if location else message


def _parse_portfolio_csv(text: str):
    """Return ([{row, data}], errors) from CSV text with optional header row."""
    rows = list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))
    parsed = []
    if not rows:
        return parsed, [{"row": 0, "error": "CSV is empty"}]
    header = [cell.strip().lower() for cell in rows[0]]
    has_header = "committee" in header and "name" in header
    if has_header:
        index = {field: header.index(field) for field in PORTFOLIO_CSV_FIELDS if field in header}
        missing = [field for field in ("committee", "group", "name") if field not in index]
        if missing:
            return [], [{"row": 1, "error": f"Header is missing column(s): {', '.join(missing)}"}]
        body = rows[1:]
        line_offset = 2
    else:
        index = {"committee": 0, "group": 1, "name": 2, "slots": 3, "active": 4}
        body = rows
        line_offset = 1
    for offset, cells in enumerate(body):
        if not any(str(cell).strip() for cell in cells):
            continue
        raw = {field: cells[idx] for field, idx in index.items() if idx < len(cells)}
        parsed.append({"row": offset + line_offset, "data": raw})
    return parsed, []


@api_router.get("/admin/portfolios/template.csv")
async def admin_portfolio_template(request: Request):
    require_admin(request)
    sample = [
        ["committee", "group", "name", "slots", "active"],
        ["UN Trade And Development", "Countries", "Brazil", "1", "true"],
        ["UN Trade And Development", "Countries", "Japan", "1", "true"],
        ["International Press", "Press Corps", "Journalism", "15", "true"],
        ["Lok Sabha", "NDA", "Narendra Modi", "1", "true"],
    ]
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerows(sample)
    return Response(
        content="\ufeff" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="portfolios-template.csv"'},
    )


@api_router.get("/admin/portfolios", response_model=List[PortfolioOut])
async def admin_list_portfolios(request: Request):
    require_admin(request)
    docs = await db.portfolios.find({}, {"_id": 0}).sort(
        [("committee", ASCENDING), ("order", ASCENDING)]
    ).to_list(5000)
    taken, allotted_keys = await _matrix_taken_counts()
    for doc in docs:
        stored = doc.get("status") or "available"
        doc["stored_status"] = stored
        key = (doc.get("committee"), (doc.get("name") or "").strip())
        doc["status"] = _effective_portfolio_status(
            stored,
            int(doc.get("slots") or 1),
            taken.get(key, 0),
            key in allotted_keys,
        )
    return docs


@api_router.post("/admin/portfolios", response_model=PortfolioOut)
async def admin_create_portfolio(request: Request, input: PortfolioCreate):
    require_admin(request)
    duplicate = await db.portfolios.find_one(
        {"committee": input.committee, "name": input.name}, {"_id": 1}
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="This committee already has a portfolio with that name")
    doc = input.model_dump()
    doc["id"] = str(uuid.uuid4())
    if doc.get("order") is None:
        doc["order"] = await _next_portfolio_order()
    await db.portfolios.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api_router.put("/admin/portfolios/{portfolio_id}", response_model=PortfolioOut)
async def admin_update_portfolio(portfolio_id: str, request: Request, input: PortfolioUpdate):
    require_admin(request)
    changes = input.model_dump(exclude_unset=True, exclude_none=True)
    if not changes:
        raise HTTPException(status_code=400, detail="No fields to update")
    existing = await db.portfolios.find_one({"id": portfolio_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Portfolio not found")
    committee = changes.get("committee", existing.get("committee"))
    name = changes.get("name", existing.get("name"))
    if committee != existing.get("committee") or name != existing.get("name"):
        clash = await db.portfolios.find_one(
            {"committee": committee, "name": name, "id": {"$ne": portfolio_id}}, {"_id": 1}
        )
        if clash:
            raise HTTPException(
                status_code=409,
                detail="Another portfolio in this committee already uses that name",
            )
    await db.portfolios.update_one({"id": portfolio_id}, {"$set": changes})
    return await db.portfolios.find_one({"id": portfolio_id}, {"_id": 0})


@api_router.delete("/admin/portfolios/{portfolio_id}")
async def admin_delete_portfolio(portfolio_id: str, request: Request):
    require_admin(request)
    result = await db.portfolios.delete_one({"id": portfolio_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Portfolio not found")
    return {"deleted": True, "id": portfolio_id}


@api_router.post("/admin/portfolios/bulk")
async def admin_bulk_portfolios(
    request: Request,
    mode: str = Query("append", pattern="^(append|replace_committee)$"),
):
    require_admin(request)
    raw_body = await request.body()
    content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    content_text = raw_body.decode("utf-8-sig", errors="replace").strip()
    if not content_text:
        raise HTTPException(status_code=400, detail="Request body is empty")

    parse_errors = []
    raw_rows = []
    looks_like_json = content_type == "application/json" or content_text[:1] in ("[", "{")
    if looks_like_json:
        try:
            payload = json.loads(content_text)
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid JSON: {exc.msg} (line {exc.lineno})",
            )
        if isinstance(payload, dict):
            payload = payload.get("rows", payload.get("portfolios"))
        if not isinstance(payload, list):
            raise HTTPException(status_code=400, detail="JSON payload must be an array of portfolio rows")
        for index, item in enumerate(payload):
            if isinstance(item, dict):
                raw_rows.append({"row": index + 1, "data": item})
            else:
                parse_errors.append({"row": index + 1, "error": "Each row must be an object"})
    else:
        csv_rows, csv_errors = _parse_portfolio_csv(content_text)
        parse_errors.extend(csv_errors)
        for item in csv_rows:
            raw_rows.append({"row": item["row"], "data": item["data"]})

    valid_rows = []
    errors = list(parse_errors)
    for item in raw_rows:
        try:
            valid_rows.append((item["row"], _portfolio_row_from_raw(item["data"])))
        except ValidationError as exc:
            errors.append({"row": item["row"], "error": _validation_message(exc)})
        except ValueError as exc:
            errors.append({"row": item["row"], "error": str(exc)})

    if not valid_rows:
        return {
            "mode": mode, "received": len(raw_rows) + len(parse_errors),
            "added": 0, "updated": 0, "skipped": 0, "errors": errors,
        }

    added = updated = skipped = 0
    next_order = await _next_portfolio_order()

    if mode == "replace_committee":
        committees = sorted({row.committee for _, row in valid_rows})
        # Keep each committee where it was in the public matrix.
        bases = {}
        next_new_committee = next_order
        for committee in committees:
            first = await db.portfolios.find_one(
                {"committee": committee}, {"order": 1}, sort=[("order", ASCENDING)]
            )
            if first and first.get("order") is not None:
                bases[committee] = int(first["order"])
            else:
                bases[committee] = next_new_committee
                next_new_committee += 1
        await db.portfolios.delete_many({"committee": {"$in": committees}})

        last_index = {}
        for index, (_, row) in enumerate(valid_rows):
            last_index[(row.committee, row.name)] = index
        counters = dict(bases)
        docs = []
        for index, (_, row) in enumerate(valid_rows):
            if last_index[(row.committee, row.name)] != index:
                skipped += 1
                continue
            doc = row.model_dump()
            if doc.get("active") is None:
                doc["active"] = True
            if doc.get("status") is None:
                doc["status"] = "available"
            doc["id"] = str(uuid.uuid4())
            if row.order is not None:
                doc["order"] = row.order
            else:
                doc["order"] = counters.get(row.committee, next_new_committee)
                counters[row.committee] = doc["order"] + 1
            docs.append(doc)
        if docs:
            await db.portfolios.insert_many(docs)
        added = len(docs)
    else:
        for _, row in valid_rows:
            existing = await db.portfolios.find_one(
                {"committee": row.committee, "name": row.name}, {"_id": 0}
            )
            if existing:
                changes = {"group": row.group, "slots": row.slots}
                if row.active is not None:
                    changes["active"] = row.active
                if row.order is not None:
                    changes["order"] = row.order
                if all(existing.get(key) == value for key, value in changes.items()):
                    skipped += 1
                else:
                    await db.portfolios.update_one(
                        {"id": existing["id"]}, {"$set": changes}
                    )
                    updated += 1
            else:
                doc = row.model_dump()
                if doc.get("active") is None:
                    doc["active"] = True
                if doc.get("status") is None:
                    doc["status"] = "available"
                doc["id"] = str(uuid.uuid4())
                if row.order is not None:
                    doc["order"] = row.order
                else:
                    doc["order"] = next_order
                    next_order += 1
                await db.portfolios.insert_one(doc)
                added += 1

    return {
        "mode": mode,
        "received": len(raw_rows) + len(parse_errors),
        "added": added,
        "updated": updated,
        "skipped": skipped,
        "errors": errors,
    }


class FeePhaseSettings(BaseModel):
    """Admin-editable current registration phase and whole-rupee fees."""
    fee_label: str = Field(min_length=1, max_length=40)
    base_fee: int = Field(ge=0, le=1000000)
    kva_fee: int = Field(ge=0, le=1000000)

    @field_validator("fee_label")
    @classmethod
    def _clean_label(cls, value: str) -> str:
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise ValueError("Phase name cannot be empty")
        return cleaned


@api_router.get("/admin/fee-phase")
async def admin_get_fee_phase(request: Request):
    """Current phase/fees, plus the env defaults used after a reset."""
    require_admin(request)
    current = await _get_fee_settings()
    return {**current, "defaults": _env_fee_settings()}


@api_router.put("/admin/fee-phase")
async def admin_update_fee_phase(request: Request, input: FeePhaseSettings):
    """Switch the active phase/fees for new registrations. Existing registrations are untouched."""
    require_admin(request)
    doc = {
        "_id": FEE_PHASE_KEY,
        "fee_label": input.fee_label,
        "base_fee": input.base_fee,
        "kva_fee": input.kva_fee,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "updated_by": "admin",
    }
    await db.settings.replace_one({"_id": FEE_PHASE_KEY}, doc, upsert=True)
    return await _get_fee_settings()


@api_router.delete("/admin/fee-phase")
async def admin_reset_fee_phase(request: Request):
    """Drop the admin override and fall back to BASE_FEE / KVA_FEE / FEE_LABEL env values."""
    require_admin(request)
    await db.settings.delete_one({"_id": FEE_PHASE_KEY})
    return await _get_fee_settings()


class DiscountCodeIn(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    discount_amount: int = Field(ge=1, le=100000)
    description: Optional[str] = Field(default=None, max_length=200)


@api_router.get("/admin/discount-codes")
async def admin_list_discount_codes(request: Request):
    require_admin(request)
    codes = await db.discount_codes.find({}, {"_id": 0}).sort("code", ASCENDING).to_list(2000)
    uses: dict[str, int] = {}
    async for row in db.registrations.aggregate([
        {"$match": {"discount_code": {"$type": "string"}}},
        {"$group": {"_id": "$discount_code", "count": {"$sum": 1}}},
    ]):
        uses[row["_id"]] = int(row["count"])
    for c in codes:
        c["uses"] = uses.get(c.get("code"), 0)
    return codes


@api_router.post("/admin/discount-codes")
async def admin_save_discount_code(input: DiscountCodeIn, request: Request):
    """Create a code, or change the amount/description of an existing one."""
    require_admin(request)
    code = input.code.strip().upper()
    doc = {"code": code, "discount_amount": input.discount_amount,
           "description": (input.description or "").strip() or f"{code} - Rs {input.discount_amount} off"}
    await db.discount_codes.update_one({"code": code}, {"$set": doc}, upsert=True)
    return doc


@api_router.delete("/admin/discount-codes/{code}")
async def admin_delete_discount_code(code: str, request: Request):
    require_admin(request)
    result = await db.discount_codes.delete_one({"code": code.strip().upper()})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Discount code not found")
    return {"deleted": True, "code": code.strip().upper()}


@api_router.post("/campus-ambassadors", response_model=CampusAmbassador)
async def create_campus_ambassador(input: CampusAmbassadorCreate, background_tasks: BackgroundTasks):
    existing = await db.campus_ambassadors.find_one(
        {"$or": [{"email": input.email.lower()}, {"phone": input.phone.strip()}]}, {"_id": 1}
    )
    if existing:
        raise HTTPException(
            status_code=409,
            detail="This email or phone number has already applied. Contact us on WhatsApp if you need changes.",
        )
    ca = CampusAmbassador(**input.model_dump())
    doc = ca.model_dump()
    doc["created_at"] = doc["created_at"].isoformat()
    await db.campus_ambassadors.insert_one(doc)
    # No email is sent for campus ambassador applications (only the two automatic emails are used).
    return ca


@api_router.get("/campus-ambassadors", response_model=List[CampusAmbassador])
async def list_campus_ambassadors(request: Request, limit: int = Query(50, ge=1, le=5000)):
    require_admin(request)
    cas = await db.campus_ambassadors.find({}, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    for c in cas:
        if isinstance(c.get("created_at"), str):
            c["created_at"] = datetime.fromisoformat(c["created_at"])
    return cas


@api_router.delete("/campus-ambassadors/{ambassador_id}")
async def delete_campus_ambassador(ambassador_id: str, request: Request):
    """Delete a campus ambassador application."""
    require_admin(request)
    result = await db.campus_ambassadors.delete_one({"id": ambassador_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Ambassador application not found")
    return {"deleted": True, "id": ambassador_id}


app.include_router(api_router)

_cors_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=_cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


def _log_config_warnings() -> None:
    """Make misconfiguration obvious in the server log at startup."""
    weak = {"", "change-me", "changeme", "admin", "password"}
    if ADMIN_KEY.lower() in weak:
        logger.warning("ADMIN_KEY is not set (or is a placeholder): the admin panel is DISABLED until you set it in backend/.env")
    elif len(ADMIN_KEY) < 16:
        logger.warning("ADMIN_KEY is short (%d chars). Use 16+ random characters before going live.", len(ADMIN_KEY))
    if not KVA_ACCESS_CODE:
        logger.warning("KVA_ACCESS_CODE is not set: KVA-student registration is disabled")
    if not _email_configured():
        if EMAIL_PROVIDER == "brevo":
            logger.warning(
                "Email is not configured: EMAIL_API_KEY / MAIL_FROM_EMAIL missing for EMAIL_PROVIDER=brevo"
            )
        elif EMAIL_PROVIDER == "smtp":
            logger.warning(
                "SMTP is not configured: no emails will be sent (set SMTP_USER / SMTP_PASSWORD in backend/.env, "
                "or set EMAIL_PROVIDER=brevo with EMAIL_API_KEY and MAIL_FROM_EMAIL)"
            )
        else:
            logger.warning(
                "EMAIL_PROVIDER=%r is not supported (use 'smtp' or 'brevo'): no emails will be sent",
                EMAIL_PROVIDER,
            )
    if "*" in _cors_origins:
        logger.warning("CORS_ORIGINS is '*' (any website can call the API). Set it to your site URL before going live.")
    cloudinary_parts = [
        _env("CLOUDINARY_CLOUD_NAME"),
        _env("CLOUDINARY_API_KEY"),
        _env("CLOUDINARY_API_SECRET"),
    ]
    if any(cloudinary_parts) and not all(cloudinary_parts):
        logger.warning(
            "Cloudinary screenshot cleanup is disabled: set CLOUDINARY_CLOUD_NAME, "
            "CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET together"
        )


# ---------------- Serve the built website (optional) ----------------
# When frontend/build exists (after `npm run build`) this server also hosts the website, so the whole
# app lives on ONE address (e.g. http://localhost:8000) and can be shared with a single tunnel/URL.
_BUILD_INDEX = FRONTEND_BUILD_DIR / "index.html"
if _BUILD_INDEX.is_file():

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (FRONTEND_BUILD_DIR / full_path).resolve()
        if full_path and candidate.is_file() and FRONTEND_BUILD_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        if full_path and candidate.is_dir():
            candidate_index = (candidate / "index.html").resolve()
            if FRONTEND_BUILD_DIR.resolve() in candidate_index.parents and candidate_index.is_file():
                return FileResponse(candidate_index)
        if Path(full_path).suffix:  # a missing .js/.css/.png must be a real 404, not the app page
            raise HTTPException(status_code=404, detail="Not found")
        return FileResponse(_BUILD_INDEX)
