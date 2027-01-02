# KVAMUN 2027

React website + FastAPI backend + MongoDB. Delegates register, pay by UPI (QR), upload a mandatory
payment screenshot, an admin verifies the payment and allots a portfolio, and the delegate gets emails.
Screenshots are compressed in the browser and uploaded directly to Cloudinary (free plan); admins can
view and download them from the Payments tab. When a registration is deleted or its screenshot is
replaced, the backend removes the old image from Cloudinary (best effort) if backend Cloudinary API
credentials are configured. Existing registrations and legacy UTR values are kept untouched.
Pages: `/` landing + registration, `/kva` KVA students, `/matrix` live portfolio matrix,
`/status` delegate status, `/admin` admin panel.

## Run it locally
Needs Python 3.12, Node 20+, and MongoDB (local `mongod`, or a free Atlas cluster).
```
cd backend && pip install -r requirements.txt
cp .env.example .env            # then fill it in (Windows: Copy-Item .env.example .env)
cd ../frontend && npm install && npm run build
cd ../backend && uvicorn server:app --port 8000      # site + API at http://localhost:8000
```
Developing the frontend with hot reload: keep the backend running, then `cd frontend && npm start`
(http://localhost:3000; `/api` is forwarded to port 8000 automatically).

Payment screenshots use Cloudinary: set `REACT_APP_CLOUDINARY_CLOUD_NAME` and
`REACT_APP_CLOUDINARY_UPLOAD_PRESET` in `frontend/.env` for local development and in the Render
Static Site environment for production. The preset must be an **unsigned** upload preset restricted
to images. These are frontend build-time variables, so rebuild/redeploy the static site after changing them.

To also delete replaced/deleted screenshots from Cloudinary, add these to the **backend** environment:
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Cleanup is best-effort: admin
and delegate actions still succeed if these are missing or Cloudinary is temporarily unavailable.

## Changing things later — no code edits, no rebuild
Edit `backend/.env` and restart the backend (`.env.example` explains every line):

| What | Variables |
|---|---|
| UPI ID / QR / payee name | `UPI_ID`, `UPI_PAYEE_NAME` (QR is generated from these) |
| Email account | `EMAIL_PROVIDER`, `EMAIL_API_KEY` (Brevo) or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_USE_TLS` (SMTP), `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` |
| Fees and phase label (defaults) | `BASE_FEE`, `KVA_FEE`, `FEE_LABEL` (Admin → Phase & fees can override live; existing registrations keep their fee) |
| WhatsApp / contact email / dates / venue / countdown | `WHATSAPP_NUMBER`, `CONTACT_EMAIL`, `EVENT_DATES`, `EVENT_VENUE`, `EVENT_START` |
| Admin password, KVA code | `ADMIN_KEY`, `KVA_ACCESS_CODE` |

Managed in the **/admin** panel (stored in the database): active registration phase and fees
(Phase & fees tab), committees and portfolios (Portfolios tab, CSV import), discount codes
(Discount codes tab), payments, allotments. Changing the phase/fees affects only new registrations;
existing registrations keep their stored fee and phase.
Still in code: the list of people in the WhatsApp menu (`frontend/src/components/landing/contacts.js`),
images (`frontend/public/images/`), and page wording. These need `npm run build` after editing.

Test your email setup any time: `cd backend && python check_email.py you@example.com all`.

## SEO
Page titles, descriptions, canonical URLs, Open Graph/Twitter cards, `sitemap.xml` and per-route
static HTML entries are generated at build time from `frontend/src/seo-routes.json`; `robots.txt`
lives in `frontend/public/`. Event structured data (JSON-LD), the shared social image and base meta
tags are in `frontend/public/index.html` and `frontend/public/images/og-image.jpg`. Search-result
favicons live at the root of `frontend/public/` (`favicon.ico`, `favicon-48x48.png`, `favicon-96x96.png`,
`favicon-192x192.png`, `apple-touch-icon.png`). If event dates or
the venue change, update those base tags along with the page wording, then rebuild. `npm run build`
automatically runs the SEO post-build step (`scripts/generate-seo.js`). `/terms` is intentionally
`noindex, follow` and excluded from `sitemap.xml` so search results stay focused on the main pages.

On Render static hosting, keep these **Rewrite** rules in the Dashboard (above the catch-all
`/* -> /index.html` rule) so slashless URLs serve their route-specific HTML instead of the home
`index.html`: `/matrix -> /matrix/index.html`, `/status -> /status/index.html`,
`/terms -> /terms/index.html`, `/kva -> /kva/index.html`, `/admin -> /admin/index.html`,
`/a -> /a/index.html`.

## Sharing a running copy with teammates for testing
* **Same Wi-Fi / quick:** run it as above and send `http://<your-computer-ip>:8000`.
* **Anywhere:** run it, then `ngrok http 8000` or `cloudflared tunnel --url http://localhost:8000` and send the link.
  Set `SITE_URL` to that link if you want email links to open it.
* **Always** give testers a separate `DB_NAME` (e.g. `kvamun2027_test`) and leave SMTP / `EMAIL_API_KEY` empty, or
  fake registrations will land in the real database and real emails will go to the typed addresses.
* Never send anyone your `.env`.

## Going live checklist
`ADMIN_KEY` 16+ random chars · `KVA_ACCESS_CODE` set · `CORS_ORIGINS` = your site URL · `SITE_URL` = your public
URL · `DB_NAME` = the real one · email configured and tested (SMTP App Password or Brevo API key) · Atlas network access allows your server · Render Static Site has `REACT_APP_CLOUDINARY_CLOUD_NAME` and `REACT_APP_CLOUDINARY_UPLOAD_PRESET` set (unsigned image preset) · Render backend has `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` set if automatic screenshot cleanup is wanted
· back up the database before the event (Admin → Download Excel gives a full multi-sheet workbook:
Summary, Registrations, Allotments & Attendance, and Campus Ambassadors; CSV export is also available).
The server prints warnings at startup for anything above that is missing.

## Automated tests
`cd backend && pip install -r requirements-dev.txt && pytest` - tests covering registration, phase/fee changes, KVA/discount
rules, mandatory payment screenshots, allotment capacity, admin security, CSV/Excel exports, email, and site serving (no real database or email needed).
