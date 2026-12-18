# KVAMUN 2027

React website + FastAPI backend + MongoDB. Delegates register, pay by UPI (QR), an admin verifies the
payment and allots a portfolio, and the delegate gets emails. Pages: `/` landing + registration,
`/kva` KVA students, `/matrix` live portfolio matrix, `/status` delegate status, `/admin` admin panel.

## Fastest way to run it (everyone on the team): Docker
```
docker compose up --build
```
Open http://localhost:8000 — admin at http://localhost:8000/admin (key `test-admin-key-change-me-123`,
KVA code `KVATEST`, unless you set your own in `docker.env`, see `docker.env.example`).
It uses its own throw-away database and **sends no emails**, so it can never touch real registrations.

## Run without Docker
Needs Python 3.12, Node 20+, and MongoDB (local `mongod`, or a free Atlas cluster).
```
cd backend && pip install -r requirements.txt
cp .env.example .env            # then fill it in (Windows: copy)
cd ../frontend && npm install && npm run build
cd ../backend && uvicorn server:app --port 8000      # site + API at http://localhost:8000
```
Developing the frontend with hot reload: keep the backend running, then `cd frontend && npm start`
(http://localhost:3000; `/api` is forwarded to port 8000 automatically).

## Changing things later — no code edits, no rebuild
Edit `backend/.env` and restart the backend (`.env.example` explains every line):

| What | Variables |
|---|---|
| UPI ID / QR / payee name | `UPI_ID`, `UPI_PAYEE_NAME` (QR is generated from these) |
| SMTP email account | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` |
| Fees and label | `BASE_FEE`, `KVA_FEE`, `FEE_LABEL` |
| WhatsApp / contact email / dates / venue / countdown | `WHATSAPP_NUMBER`, `CONTACT_EMAIL`, `EVENT_DATES`, `EVENT_VENUE`, `EVENT_START` |
| Admin password, KVA code | `ADMIN_KEY`, `KVA_ACCESS_CODE` |

Managed in the **/admin** panel (stored in the database): committees and portfolios (Portfolios tab,
CSV import), discount codes (Discount codes tab), payments, allotments.
Still in code: the list of people in the WhatsApp menu (`frontend/src/components/landing/contacts.js`),
images (`frontend/public/images/`), and page wording. These need `npm run build` after editing.

Test your email setup any time: `cd backend && python check_email.py you@example.com all`.

## Sharing a running copy with teammates for testing
* **Same Wi-Fi / quick:** run it as above and send `http://<your-computer-ip>:8000`.
* **Anywhere:** run it, then `ngrok http 8000` or `cloudflared tunnel --url http://localhost:8000` and send the link.
  Set `SITE_URL` to that link if you want email links to open it.
* **Always** give testers a separate `DB_NAME` (e.g. `kvamun2027_test`) and leave SMTP empty, or fake
  registrations will land in the real database and real emails will go to the typed addresses.
* Never send anyone your `.env`.

## Going live checklist
`ADMIN_KEY` 16+ random chars · `KVA_ACCESS_CODE` set · `CORS_ORIGINS` = your site URL · `SITE_URL` = your public
URL · `DB_NAME` = the real one · SMTP App Password set and tested · Atlas network access allows your server
· back up the database before the event (Admin → Registrations → CSV export is a quick extra copy).
The server prints warnings at startup for anything above that is missing.

## Automated tests
`cd backend && pip install -r requirements-dev.txt && pytest` — 45 tests covering registration, KVA/discount
rules, payments, allotment capacity, admin security, email, and site serving (no real database or email needed).
