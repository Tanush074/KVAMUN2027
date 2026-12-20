"""KVAMUN 2027 email templates: one shared layout + per-event content.
Email-safe: table layout, inline CSS, 600px, plain-text fallback. All values are HTML-escaped.

Usage:
    subject, html, text = render_email("allotment_confirmed", site_url=SITE_URL, name=..., reg_id=..., ...)
"""
from html import escape as e
from urllib.parse import quote

NAVY, BLUE, GREEN, AMBER, RED = "#0B3D66", "#1D9BD8", "#5E9E22", "#B45309", "#DC2626"
BG, BORDER, TEXT, MUTED = "#F4F9F9", "#E5E5E5", "#1F2A44", "#4A4E69"
FONT = "Arial,Helvetica,sans-serif"
SERIF = "Georgia,'Times New Roman',serif"

# kind -> (subject, pill text, pill colour, headline, intro paragraph)
KINDS = {
    "registration_received": ("Registration received", "RECEIVED", BLUE, "We've got your registration",
        "Thank you for registering for Kaanger Valley Academy Model United Nations 2027. Complete your payment to secure your seat."),
    "allotment_confirmed": ("Registration confirmed", "CONFIRMED", GREEN, "You're officially in!",
        "Your payment is verified and your portfolio has been allotted. Your registration is now complete. Welcome to KVAMUN 2027."),
    "payment_rejected": ("Payment could not be verified", "ACTION NEEDED", RED, "We couldn't match your payment",
        "The UTR (transaction ID) you submitted didn't match any payment we received, so it may have been entered incorrectly. Please check it and resubmit; it only takes a minute."),
}


def _row(label, value, mono=False):
    v = (f"<span style=\"font-family:Consolas,Menlo,monospace;font-size:12px;color:{BLUE};word-break:break-all;\">{value}</span>"
         if mono else value)
    return (f'<tr><td style="padding:11px 0;border-bottom:1px solid {BORDER};font-size:13px;color:{MUTED};width:38%;">{label}</td>'
            f'<td align="right" style="padding:11px 0;border-bottom:1px solid {BORDER};font-size:14px;color:{TEXT};font-weight:600;">{v}</td></tr>')


def _button(url, label, color=BLUE):
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr>'
            f'<td bgcolor="{color}" style="border-radius:999px;"><a href="{e(url)}" target="_blank" '
            f'style="display:inline-block;padding:14px 34px;font-family:{FONT};font-size:15px;font-weight:700;'
            f'color:#ffffff;text-decoration:none;border-radius:999px;">{e(label)}</a></td></tr></table>')


def _highlight_card(ctx):
    """Allotment card if allotted, otherwise the delegate's preferences."""
    if ctx.get("allotted_portfolio"):
        return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:14px;overflow:hidden;">'
                f'<tr><td bgcolor="{NAVY}" style="background-color:{NAVY};background-image:linear-gradient(135deg,{NAVY},{BLUE});padding:22px 24px;">'
                f'<div style="font-family:{FONT};font-size:11px;letter-spacing:2px;color:#A9E2F5;font-weight:700;">YOUR ALLOTMENT</div>'
                f'<div style="font-family:{SERIF};font-size:26px;line-height:1.25;color:#ffffff;font-weight:700;margin-top:8px;">{e(ctx["allotted_portfolio"])}</div>'
                f'<div style="font-family:{FONT};font-size:14px;color:#D6F0FA;margin-top:4px;">{e(ctx.get("allotted_committee", ""))}</div>'
                f'</td></tr></table>')
    prefs = [("1st choice", ctx.get("portfolio_preference")), ("2nd choice", ctx.get("portfolio_preference_alt")),
             ("2nd committee", ctx.get("committee_preference_2")),
             ("Backup", ctx.get("portfolio_preference_2"))]
    rows = "".join(
        f'<tr><td style="padding:5px 0;font-size:12px;color:{MUTED};width:30%;">{l}</td>'
        f'<td style="padding:5px 0;font-size:14px;color:{NAVY};font-weight:600;">{e(v)}</td></tr>'
        for l, v in prefs if v)
    comm = ctx.get("committee_preference")
    if not comm and not rows:
        return ""
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{BG};border:1px solid {BORDER};border-radius:14px;">'
            f'<tr><td style="padding:18px 22px;"><div style="font-family:{FONT};font-size:11px;letter-spacing:2px;color:{BLUE};font-weight:700;">YOUR PREFERENCES</div>'
            f'<div style="font-family:{SERIF};font-size:20px;color:{NAVY};font-weight:700;margin:6px 0 8px;">{e(comm or "")}</div>'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table>'
            f'<div style="font-size:11px;color:{MUTED};margin-top:8px;">Final allotment is by the Secretariat.</div></td></tr></table>')


def _next_steps(kind):
    steps = {
        "registration_received": ["Pay the exact amount shown on your registration (the paise help us match your payment).",
                                  "Submit your 12-digit UTR on the website.",
                                  "We verify it, then the Secretariat allots your portfolio. You'll get a confirmation email."],
        "allotment_confirmed": ["Read your committee's background guide (shared soon).",
                                "Research your portfolio's stance on the agenda.",
                                "Keep your Registration ID handy for check-in."],
        "payment_rejected": ["Open your UPI app, go to payment history and find this payment. Copy the 12-digit UTR / UPI reference number.",
                             "Tap the Resubmit Payment button above and enter the correct UTR (add a screenshot if you can).",
                             "Still stuck? Message us on WhatsApp with your Registration ID."],
    }[kind]
    items = "".join(
        f'<tr><td valign="top" style="padding:6px 12px 6px 0;"><div style="width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;'
        f'background:{GREEN};color:#fff;font-size:12px;font-weight:700;">{i}</div></td>'
        f'<td style="padding:6px 0;font-size:14px;line-height:1.5;color:{TEXT};">{e(s)}</td></tr>' for i, s in enumerate(steps, 1))
    return f'<table role="presentation" cellpadding="0" cellspacing="0">{items}</table>'


def render_email(kind, *, site_url, name, reg_id, wa_number="919179583102", **ctx):
    """ctx may include: committee_preference, portfolio_preference, portfolio_preference_alt,
    committee_preference_2, portfolio_preference_2, allotted_committee, allotted_portfolio,
    amount, reason, event_dates, venue"""
    subject_tail, pill, pill_color, headline, intro = KINDS[kind]
    subject = f"KVAMUN 2027 \u2014 {subject_tail}"
    site = site_url.rstrip("/")
    first = (name or "Delegate").split()[0]
    cta = {"registration_received": None, "allotment_confirmed": "View My Registration", "payment_rejected": "Resubmit Payment"}[kind]
    link = f"{site}/status?id={quote(reg_id)}"
    details = _row("Registration ID", e(reg_id), mono=True)
    if ctx.get("amount"):
        details += _row("Amount", f"\u20b9{e(str(ctx['amount']))}")
    status_txt = {"registration_received": "Our team will process it", "allotment_confirmed": "Fully registered",
                  "payment_rejected": "UTR not matched"}[kind]
    details += _row("Status", f'<span style="color:{pill_color};">{status_txt}</span>')
    reason = ""
    if kind == "payment_rejected" and ctx.get("reason"):
        reason = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">'
                  f'<tr><td style="background:#FEF2F2;border-left:4px solid {RED};padding:12px 16px;font-size:14px;color:{TEXT};">'
                  f'<strong>Note from the team:</strong> {e(ctx["reason"])}</td></tr></table>')
    card = _highlight_card(ctx) if kind in ("allotment_confirmed", "registration_received") else ""
    when = e(ctx.get("event_dates", "17th-18th April 2027 (Tentative)"))
    where = e(ctx.get("venue", "Kaanger Valley Academy, Raipur"))
    if cta:
        cta_html = (f'<tr><td style="padding:26px 32px 10px;">{_button(link, cta, GREEN if kind == "allotment_confirmed" else BLUE)}'
                    f'<p style="margin:12px 0 0;text-align:center;font-size:12px;color:{MUTED};">Sign in with the email you registered with. Your Registration ID is filled in for you.</p></td></tr>')
    else:
        cta_html = ""

    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:{BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{e(headline)} \u2013 KVAMUN 2027</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="{BG}"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid {BORDER};border-radius:18px;overflow:hidden;font-family:{FONT};">

<!-- Banner -->
<tr><td align="center" bgcolor="{NAVY}" style="background-color:{NAVY};background-image:linear-gradient(135deg,{NAVY} 0%,#0F5A8F 55%,{BLUE} 100%);padding:34px 24px 30px;">
  <img src="{e(site)}/images/logo.png" width="72" height="72" alt="KVAMUN" style="display:block;margin:0 auto 14px;border-radius:36px;border:2px solid rgba(255,255,255,0.5);">
  <div style="font-family:{SERIF};font-size:30px;line-height:1.1;font-weight:700;color:#ffffff;">KVAMUN <span style="color:#9BE15D;">2027</span></div>
  <div style="font-size:11px;letter-spacing:3px;color:#A9E2F5;margin-top:8px;">KAANGER VALLEY ACADEMY MODEL UNITED NATIONS</div>
  <div style="margin-top:18px;"><span style="display:inline-block;background:{pill_color};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:2px;padding:6px 16px;border-radius:999px;">{pill}</span></div>
</td></tr>
<tr><td height="4" style="font-size:0;line-height:0;background:{GREEN};">&nbsp;</td></tr>

<!-- Body -->
<tr><td style="padding:34px 32px 8px;">
  <h1 style="margin:0 0 14px;font-family:{SERIF};font-size:26px;line-height:1.25;color:{NAVY};">{e(headline)}</h1>
  <p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:{TEXT};">Hello <strong>{e(first)}</strong>,</p>
  <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:{TEXT};">{e(intro)}</p>
  {card}
  {reason}
</td></tr>

<tr><td style="padding:14px 32px 4px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">{details}</table>
</td></tr>

<!-- CTA -->
{cta_html}

<!-- Next steps -->
<tr><td style="padding:22px 32px 6px;">
  <div style="font-size:11px;letter-spacing:2px;color:{BLUE};font-weight:700;margin-bottom:8px;">WHAT HAPPENS NEXT</div>
  {_next_steps(kind)}
</td></tr>

<!-- Event strip -->
<tr><td style="padding:22px 32px 30px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{BG};border:1px solid {BORDER};border-radius:12px;">
    <tr><td width="50%" style="padding:14px 18px;font-size:13px;color:{MUTED};"><div style="font-size:11px;letter-spacing:1.5px;color:{BLUE};font-weight:700;">WHEN</div><div style="color:{NAVY};font-weight:600;margin-top:3px;">{when}</div></td>
    <td width="50%" style="padding:14px 18px;font-size:13px;color:{MUTED};"><div style="font-size:11px;letter-spacing:1.5px;color:{BLUE};font-weight:700;">WHERE</div><div style="color:{NAVY};font-weight:600;margin-top:3px;">{where}</div></td></tr>
  </table>
</td></tr>

<!-- Footer -->
<tr><td bgcolor="{NAVY}" align="center" style="background:{NAVY};padding:24px 24px 26px;">
  <div style="font-size:14px;color:#ffffff;font-weight:600;">Questions? We're here to help.</div>
  <div style="margin-top:10px;"><a href="https://wa.me/{e(wa_number)}" style="color:#9BE15D;font-size:14px;font-weight:700;text-decoration:none;">Chat on WhatsApp</a>
  <span style="color:#6FA3C7;"> &nbsp;|&nbsp; </span><a href="{e(site)}" style="color:#A9E2F5;font-size:14px;text-decoration:none;">Visit website</a></div>
  <div style="margin-top:14px;font-size:11px;color:#8DB4D0;line-height:1.5;">You received this email because you registered for KVAMUN 2027.<br>Please keep it for your records.</div>
</td></tr>
</table></td></tr></table></body></html>"""

    lines = [headline, "", f"Hello {first},", intro, "", f"Registration ID: {reg_id}"]
    if ctx.get("allotted_portfolio"):
        lines.append(f"Allotment: {ctx['allotted_portfolio']} ({ctx.get('allotted_committee', '')})")
    elif ctx.get("committee_preference"):
        lines.append(f"Committee preference: {ctx['committee_preference']}")
    if ctx.get("amount"):
        lines.append(f"Amount: Rs {ctx['amount']}")
    lines += [f"Status: {status_txt}", "", f"Status page: {site}/status", f"WhatsApp: https://wa.me/{wa_number}"]
    return subject, html, "\n".join(lines)
