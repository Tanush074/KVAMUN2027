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
    return (f'<tr><td style="padding:11px 0;border-bottom:1px solid {BORDER};font-size:13px;color:{MUTED};width:40%;">{label}</td>'
            f'<td align="right" style="padding:11px 0;border-bottom:1px solid {BORDER};font-size:14px;color:{TEXT};font-weight:600;">{v}</td></tr>')


def _button(url, label, color=BLUE):
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr>'
            f'<td bgcolor="{color}" style="border-radius:999px;"><a href="{e(url)}" target="_blank" '
            f'style="display:inline-block;padding:14px 34px;font-family:{FONT};font-size:15px;font-weight:700;'
            f'color:#ffffff;text-decoration:none;border-radius:999px;">{e(label)}</a></td></tr></table>')


def _field_block(label, value):
    return (f'<div style="font-family:{FONT};font-size:11px;font-weight:700;color:{NAVY};margin:0 0 5px;">{e(label)}</div>'
            f'<div style="font-family:{FONT};font-size:15px;line-height:1.4;color:{NAVY};font-weight:600;'
            f'background:#F8FCFC;border:1px solid {BORDER};border-radius:10px;padding:10px 12px;">{e(value)}</div>')


def _field_cell(label, value, side="left"):
    padding = "0 6px 12px 0" if side == "left" else "0 0 12px 6px"
    return f'<td valign="top" width="50%" style="padding:{padding};">{_field_block(label, value)}</td>'


def _preferences_card(ctx):
    """Show committee preferences using the same labels as the registration form."""
    comm1 = ctx.get("committee_preference")
    p1 = ctx.get("portfolio_preference")
    p2 = ctx.get("portfolio_preference_alt")
    comm2 = ctx.get("committee_preference_2")
    p3 = ctx.get("portfolio_preference_2")
    if not (comm1 or p1 or p2):
        return ""
    rows = [
        f'<tr><td colspan="2" style="padding:0 0 12px;">{_field_block("Committee preference 1", comm1 or "—")}</td></tr>',
        f'<tr>{_field_cell("Portfolio preference 1", p1 or "—", "left")}{_field_cell("Portfolio preference 2", p2 or "—", "right")}</tr>',
    ]
    if comm2 or p3:
        rows.append(
            f'<tr><td colspan="2" style="padding:2px 0 10px;">'
            f'<div style="font-family:{FONT};font-size:13px;font-weight:700;color:{GREEN};">'
            f'Second preference <span style="font-weight:400;color:{MUTED};">(optional)</span></div></td></tr>'
        )
        if comm2:
            rows.append(f'<tr><td colspan="2" style="padding:0 0 12px;">{_field_block("Committee preference 2", comm2)}</td></tr>')
        if p3:
            rows.append(f'<tr><td colspan="2" style="padding:0 0 12px;">{_field_block("Portfolio preference", p3)}</td></tr>')
    rows_html = "".join(rows)
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:#ffffff;border:1px solid {BORDER};border-radius:16px;">'
        f'<tr><td style="padding:20px 20px 8px;">'
        f'<div style="font-family:{FONT};font-size:11px;letter-spacing:2px;color:{GREEN};font-weight:700;">YOUR PREFERENCES</div>'
        f'<div style="font-family:{SERIF};font-size:22px;line-height:1.25;color:{NAVY};font-weight:700;margin:4px 0 14px;">Committee preferences</div>'
        f'<div style="font-family:{FONT};font-size:13px;font-weight:700;color:{GREEN};margin:0 0 10px;">First preference</div>'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows_html}</table>'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px;background:#EAF5E4;border:1px solid #A8D58A;border-radius:12px;">'
        f'<tr><td style="padding:11px 14px;font-family:{FONT};font-size:13px;line-height:1.5;color:{NAVY};">'
        f'A <strong>portfolio</strong> is the country, person or role you represent, e.g. India, USA, Photographer. Final allotment is by the Secretariat.'
        f'</td></tr></table>'
        f'</td></tr></table>'
    )


def _allotment_card(ctx):
    portfolio = ctx.get("allotted_portfolio")
    if not portfolio:
        return _preferences_card(ctx)
    committee = ctx.get("allotted_committee", "")
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:#EAF5E4;border:1px solid #A8D58A;border-radius:16px;">'
        f'<tr><td style="padding:20px 20px 18px;">'
        f'<div style="font-family:{FONT};font-size:11px;letter-spacing:2px;color:{GREEN};font-weight:700;">YOUR ALLOTMENT</div>'
        f'<div style="font-family:{FONT};font-size:11px;font-weight:700;color:{MUTED};margin:12px 0 5px;">Allotted portfolio</div>'
        f'<div style="font-family:{SERIF};font-size:30px;line-height:1.2;color:{NAVY};font-weight:700;">{e(portfolio)}</div>'
        f'<div style="font-family:{FONT};font-size:11px;font-weight:700;color:{MUTED};margin:14px 0 5px;">Committee</div>'
        f'<div style="font-family:{FONT};font-size:15px;line-height:1.4;color:{NAVY};font-weight:600;'
        f'background:#ffffff;border:1px solid {BORDER};border-radius:10px;padding:10px 12px;">{e(committee)}</div>'
        f'<div style="font-family:{FONT};font-size:14px;line-height:1.5;color:{NAVY};margin-top:14px;">'
        f'<strong style="color:{GREEN};">Confirmed.</strong> Your payment is verified and this portfolio is now allotted to you.'
        f'</div></td></tr></table>'
    )


def _highlight_card(ctx):
    """Allotment card if allotted, otherwise the delegate's committee preferences."""
    if ctx.get("allotted_portfolio"):
        return _allotment_card(ctx)
    return _preferences_card(ctx)


def _next_steps(kind):
    steps = {
        "registration_received": ["Pay the amount shown on your registration using the UPI QR code or UPI ID.",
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
        f'<td style="padding:6px 0;font-family:{FONT};font-size:14px;line-height:1.5;color:{TEXT};">{e(s)}</td></tr>' for i, s in enumerate(steps, 1))
    return f'<table role="presentation" cellpadding="0" cellspacing="0">{items}</table>'


def _plain_preferences(ctx):
    """Plain-text preference summary using the registration form labels."""
    lines = []
    if ctx.get("committee_preference"):
        lines.append("Your preferences:")
        lines.append("First preference:")
        lines.append(f"Committee preference 1: {ctx['committee_preference']}")
        if ctx.get("portfolio_preference"):
            lines.append(f"Portfolio preference 1: {ctx['portfolio_preference']}")
        if ctx.get("portfolio_preference_alt"):
            lines.append(f"Portfolio preference 2: {ctx['portfolio_preference_alt']}")
        if ctx.get("committee_preference_2") or ctx.get("portfolio_preference_2"):
            lines.append("Second preference (optional):")
            if ctx.get("committee_preference_2"):
                lines.append(f"Committee preference 2: {ctx['committee_preference_2']}")
            if ctx.get("portfolio_preference_2"):
                lines.append(f"Portfolio preference: {ctx['portfolio_preference_2']}")
    return lines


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
                  f'<tr><td style="background:#FEF2F2;border:1px solid #FECACA;border-left:4px solid {RED};border-radius:12px;padding:13px 16px;font-family:{FONT};font-size:14px;line-height:1.5;color:{TEXT};">'
                  f'<strong>Note from the team:</strong> {e(ctx["reason"])}</td></tr></table>')
    card = _highlight_card(ctx)
    when = e(ctx.get("event_dates", "17th-18th April 2027 (Tentative)"))
    where = e(ctx.get("venue", "Kaanger Valley Academy, Raipur"))
    if cta:
        cta_html = (f'<tr><td style="padding:26px 32px 10px;">{_button(link, cta, GREEN if kind == "allotment_confirmed" else BLUE)}'
                    f'<p style="margin:12px 0 0;text-align:center;font-family:{FONT};font-size:12px;color:{MUTED};">Sign in with the email you registered with. Your Registration ID is filled in for you.</p></td></tr>')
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
<tr><td style="padding:32px 32px 8px;">
  <div style="font-family:{FONT};font-size:11px;letter-spacing:2px;color:{GREEN};font-weight:700;text-transform:uppercase;">KVAMUN 2027</div>
  <h1 style="margin:6px 0 14px;font-family:{SERIF};font-size:28px;line-height:1.25;color:{NAVY};">{e(headline)}</h1>
  <p style="margin:0 0 10px;font-family:{FONT};font-size:15px;line-height:1.6;color:{TEXT};">Hello <strong>{e(first)}</strong>,</p>
  <p style="margin:0 0 22px;font-family:{FONT};font-size:15px;line-height:1.6;color:{TEXT};">{e(intro)}</p>
  {card}
  {reason}
</td></tr>

<tr><td style="padding:18px 32px 4px;">
  <div style="font-family:{SERIF};font-size:20px;line-height:1.3;color:{NAVY};font-weight:700;margin-bottom:10px;">Registration details</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid {BORDER};border-radius:16px;">
    <tr><td style="padding:2px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{details}</table></td></tr>
  </table>
</td></tr>

<!-- CTA -->
{cta_html}

<!-- Next steps -->
<tr><td style="padding:22px 32px 6px;">
  <div style="font-family:{FONT};font-size:11px;letter-spacing:2px;color:{GREEN};font-weight:700;margin-bottom:4px;">WHAT HAPPENS NEXT</div>
  <div style="font-family:{SERIF};font-size:20px;line-height:1.3;color:{NAVY};font-weight:700;margin-bottom:12px;">Next steps</div>
  {_next_steps(kind)}
</td></tr>

<!-- Event strip -->
<tr><td style="padding:22px 32px 30px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{BG};border:1px solid {BORDER};border-radius:14px;">
    <tr><td width="50%" valign="top" style="padding:14px 18px;font-family:{FONT};font-size:13px;color:{MUTED};"><div style="font-size:11px;letter-spacing:1.5px;color:{GREEN};font-weight:700;">WHEN</div><div style="color:{NAVY};font-weight:600;margin-top:3px;">{when}</div></td>
    <td width="50%" valign="top" style="padding:14px 18px;font-family:{FONT};font-size:13px;color:{MUTED};"><div style="font-size:11px;letter-spacing:1.5px;color:{GREEN};font-weight:700;">WHERE</div><div style="color:{NAVY};font-weight:600;margin-top:3px;">{where}</div></td></tr>
  </table>
</td></tr>

<!-- Footer -->
<tr><td bgcolor="{NAVY}" align="center" style="background:{NAVY};padding:24px 24px 26px;">
  <div style="font-family:{FONT};font-size:14px;color:#ffffff;font-weight:600;">Questions? We're here to help.</div>
  <div style="margin-top:10px;"><a href="https://wa.me/{e(wa_number)}" style="color:#9BE15D;font-size:14px;font-weight:700;text-decoration:none;">Chat on WhatsApp</a>
  <span style="color:#6FA3C7;"> &nbsp;|&nbsp; </span><a href="{e(site)}" style="color:#A9E2F5;font-size:14px;text-decoration:none;">Visit website</a></div>
  <div style="margin-top:14px;font-size:11px;color:#8DB4D0;line-height:1.5;">You received this email because you registered for KVAMUN 2027.<br>Please keep it for your records.</div>
</td></tr>
</table></td></tr></table></body></html>"""

    lines = [headline, "", f"Hello {first},", intro, "", f"Registration ID: {reg_id}"]
    if ctx.get("allotted_portfolio"):
        lines += ["", f"Allotment: {ctx['allotted_portfolio']} ({ctx.get('allotted_committee', '')})"]
    else:
        pref_lines = _plain_preferences(ctx)
        if pref_lines:
            lines += [""] + pref_lines
    if kind == "payment_rejected" and ctx.get("reason"):
        lines += ["", f"Note from the team: {ctx['reason']}"]
    if ctx.get("amount"):
        lines.append(f"Amount: Rs {ctx['amount']}")
    lines += [f"Status: {status_txt}", "", f"Status page: {site}/status", f"WhatsApp: https://wa.me/{wa_number}"]
    return subject, html, "\n".join(lines)
