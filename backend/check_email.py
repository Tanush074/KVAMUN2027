"""Send test emails using the app's real templates — run from backend/:

    python check_email.py                          # one email to SMTP_USER / MAIL_FROM_EMAIL
    python check_email.py you@example.com          # one email to a recipient
    python check_email.py you@example.com all      # all three templates

Uses the exact templates and email settings from server.py / .env
(EMAIL_PROVIDER=smtp or brevo). Exit code 0 means every email was accepted
by the mail provider.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

import server  # noqa: E402  (loads .env and defines the templates)

SAMPLES = {
    "registration_received": {
        "name": "Test Delegate",
        "reg_id": "KVAMUN-2027-TEST",
        "committee_preference": "United Nations Security Council",
        "portfolio_preference": "India",
        "portfolio_preference_alt": "France",
        "committee_preference_2": "Lok Sabha",
        "portfolio_preference_2": "Rahul Gandhi",
        "amount": 1199,
    },
    "allotment_confirmed": {
        "name": "Test Delegate",
        "reg_id": "KVAMUN-2027-TEST",
        "committee_preference": "United Nations Security Council",
        "portfolio_preference": "India",
        "portfolio_preference_alt": "France",
        "allotted_committee": "United Nations Security Council",
        "allotted_portfolio": "India",
        "amount": 1199,
    },
    "payment_rejected": {
        "name": "Test Delegate",
        "reg_id": "KVAMUN-2027-TEST",
        "committee_preference": "United Nations Security Council",
        "portfolio_preference": "India",
        "portfolio_preference_alt": "France",
        "committee_preference_2": "Lok Sabha",
        "portfolio_preference_2": "Rahul Gandhi",
        "amount": 1199,
        "reason": "The UTR could not be matched with a received payment.",
    },
}


def main():
    recipient = sys.argv[1] if len(sys.argv) > 1 else (server.SMTP_USER or server.MAIL_FROM_EMAIL)
    which = sys.argv[2] if len(sys.argv) > 2 else "registration_received"

    print(f"provider  : {server.EMAIL_PROVIDER}")
    if server.EMAIL_PROVIDER == "smtp":
        print(f"smtp host : {server.SMTP_HOST}:{server.SMTP_PORT}")
        print(f"smtp user : {server.SMTP_USER!r}")
    else:
        print(f"api url   : {server.BREVO_API_URL}")
    print(f"from      : {server.MAIL_FROM_EMAIL!r}")
    print(f"recipient : {recipient!r}")

    if not server._email_configured():
        if server.EMAIL_PROVIDER == "brevo":
            print("\nFAIL: Brevo is not configured. Set EMAIL_API_KEY and MAIL_FROM_EMAIL in backend/.env")
        elif server.EMAIL_PROVIDER == "smtp":
            print("\nFAIL: SMTP is not configured. Set SMTP_USER and SMTP_PASSWORD in backend/.env")
            print("Gmail: enable 2-Step Verification, then create an App Password at")
            print("https://myaccount.google.com/apppasswords")
        else:
            print(f"\nFAIL: unsupported EMAIL_PROVIDER {server.EMAIL_PROVIDER!r}. Use 'smtp' or 'brevo'.")
        return 2

    if which == "all":
        types = sorted(server.ALLOWED_EMAIL_KINDS)
    elif which in server.ALLOWED_EMAIL_KINDS:
        types = [which]
    else:
        print(f"\nFAIL: unknown email type {which!r}. Choose one of: "
              f"{', '.join(sorted(server.ALLOWED_EMAIL_KINDS))} or 'all'.")
        return 2

    failures = 0
    for email_type in types:
        subject, html_body, text_body = server.render_email(
            email_type,
            site_url=server.SITE_URL,
            wa_number=server.WHATSAPP_NUMBER,
            event_dates=server.EVENT_DATES,
            venue=server.EVENT_VENUE,
            **SAMPLES[email_type],
        )
        print(f"\n-> {email_type}: {subject}")
        result = server._send_email_now(recipient, "KVAMUN Test", subject, html_body, text_body)
        if result["success"]:
            print(f"   OK (message-id {result['message_id']})")
        else:
            failures += 1
            print(f"   FAILED: {result['error']}")

    print()
    if failures:
        print(f"{failures} of {len(types)} email(s) failed.")
        return 1
    print(f"All {len(types)} email(s) accepted. Check the inbox and spam folder.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
