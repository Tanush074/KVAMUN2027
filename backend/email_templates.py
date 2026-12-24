"""KVAMUN 2027 email templates: two automatic emails, one shared layout.

Email-safe: table layout, inline CSS, 600px max width, plain-text fallback.
All dynamic values are HTML-escaped.

Usage:
    subject, html, text = render_email("allotment_confirmed", site_url=SITE_URL, name=..., reg_id=..., ...)
"""
import re
from html import escape as e

NAVY = "#0B3D66"
LIME = "#8FD94B"
GREEN = "#5E9E22"
TEXT = "#1F2A44"
MUTED = "#5C6B7A"
FIELD = "#F3F7FA"
LIGHT_GREEN = "#EFF8E7"
LIGHT_BLUE = "#EDF6FB"
CARD_BORDER = "#D6E4EF"
FONT = "Arial,Helvetica,sans-serif"
SERIF = "Georgia,'Times New Roman',serif"

# kind -> (subject tail, banner pill, preheader)
KINDS = {
    "registration_received": (
        "Registration received",
        "Registration received",
        "We've got your registration. Please check your preferences below.",
    ),
    "allotment_confirmed": (
        "Registration confirmed",
        "Fully registered",
        "You're fully registered for KVAMUN 2027. Here is your allotment.",
    ),
}


def _first_name(name):
    parts = (name or "").strip().split()
    return parts[0] if parts else "Delegate"


def _format_event_dates(value):
    """Show the date range like the email design while keeping env editable."""
    raw = (value or "").strip()
    raw = re.sub(r"\s*\(tentative\)\s*$", "", raw, flags=re.IGNORECASE).strip()
    match = re.match(
        r"^(\d{1,2})(?:st|nd|rd|th)?\s*[-\u2013\u2014]\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})$",
        raw,
    )
    if match:
        return f"{match.group(1)}\u2013{match.group(2)} {match.group(3)} {match.group(4)}"
    return raw or "17\u201318 April 2027"


def _banner(site, pill):
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="{NAVY}" '
        f'style="background:{NAVY};border-collapse:collapse;">'
        f'<tr><td style="padding:28px 36px 24px;background:{NAVY};">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
        f'<td width="86" valign="middle" style="width:86px;padding:0 18px 0 0;">'
        f'<img src="{e(site)}/images/logo.png" width="86" height="86" alt="KVAMUN 2027" '
        f'style="display:block;width:86px;height:86px;border:0;border-radius:43px;">'
        f'</td>'
        f'<td valign="middle" style="font-family:{FONT};">'
        f'<div style="font-family:{SERIF};font-size:38px;line-height:1.05;font-weight:700;'
        f'color:#ffffff;letter-spacing:0.5px;">KVAMUN <span style="color:{LIME};">2027</span></div>'
        f'<div style="font-family:{FONT};font-size:13px;line-height:1.4;color:#D7E7F4;margin-top:6px;">'
        f'Kaanger Valley Academy Model United Nations</div>'
        f'<div style="margin-top:12px;"><span style="display:inline-block;background:#ffffff;'
        f'color:{NAVY};font-family:{FONT};font-size:12px;font-weight:700;line-height:1;'
        f'padding:8px 16px;border-radius:999px;">{e(pill)}</span></div>'
        f'</td></tr></table>'
        f'</td></tr>'
        f'<tr><td height="6" style="height:6px;line-height:6px;font-size:0;background:{LIME};">&nbsp;</td></tr>'
        f'</table>'
    )


def _progress(step):
    """Two-step progress bar: step 1 = registered, step 2 = registered + allotment."""
    filled = f"background:{GREEN};"
    empty = "background:#DCE8F0;"
    green_label = f"color:{GREEN};"
    muted_label = f"color:{MUTED};"
    if step == 1:
        bar1, bar2 = filled, empty
        label1, label2 = f"\u2713 Registered", "Allotment"
        color1, color2 = green_label, muted_label
    else:
        bar1, bar2 = filled, filled
        label1, label2 = f"\u2713 Registered", f"\u2713 Allotment"
        color1, color2 = green_label, green_label
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">'
        f'<tr>'
        f'<td width="50%" style="padding:0 5px 0 0;">'
        f'<div style="height:6px;line-height:6px;font-size:0;border-radius:999px;{bar1}">&nbsp;</div></td>'
        f'<td width="50%" style="padding:0 0 0 5px;">'
        f'<div style="height:6px;line-height:6px;font-size:0;border-radius:999px;{bar2}">&nbsp;</div></td>'
        f'</tr>'
        f'<tr>'
        f'<td align="center" style="padding:10px 0 0;font-family:{FONT};font-size:13px;font-weight:700;{color1}">{label1}</td>'
        f'<td align="center" style="padding:10px 0 0;font-family:{FONT};font-size:13px;font-weight:700;{color2}">{label2}</td>'
        f'</tr></table>'
    )


def _field(label, value):
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:{FIELD};border-radius:10px;border-collapse:separate;">'
        f'<tr><td style="padding:12px 16px;font-family:{FONT};">'
        f'<div style="font-size:11px;line-height:1.3;color:{MUTED};">{e(label)}</div>'
        f'<div style="font-size:16px;line-height:1.35;color:{NAVY};font-weight:700;margin-top:4px;">{e(value)}</div>'
        f'</td></tr></table>'
    )


def _card_header(left, reg_id):
    return (
        f'<tr><td bgcolor="{NAVY}" style="background:{NAVY};padding:14px 22px;">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
        f'<td style="font-family:{FONT};font-size:15px;font-weight:700;color:#ffffff;">{e(left)}</td>'
        f'<td align="right" style="font-family:{FONT};font-size:14px;font-weight:700;color:#ffffff;'
        f'white-space:nowrap;">ID: {e(reg_id)}</td>'
        f'</tr></table></td></tr>'
    )


def _preferences_card(ctx, reg_id):
    comm1 = ctx.get("committee_preference") or "\u2014"
    p1 = ctx.get("portfolio_preference") or "\u2014"
    p2 = ctx.get("portfolio_preference_alt") or "\u2014"
    comm2 = ctx.get("committee_preference_2")
    p3 = ctx.get("portfolio_preference_2")

    second = ""
    if comm2 or p3:
        second = (
            f'<div style="border-top:1px solid {CARD_BORDER};margin:18px 0 16px;font-size:0;line-height:0;">&nbsp;</div>'
            f'<div style="font-family:{FONT};font-size:14px;font-weight:700;color:{GREEN};margin:0 0 8px;">'
            f'Committee preference 2</div>'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
            f'<td width="50%" valign="top" style="padding:0 5px 0 0;">{_field("Committee", comm2 or "\u2014")}</td>'
            f'<td width="50%" valign="top" style="padding:0 0 0 5px;">{_field("Portfolio preference", p3 or "\u2014")}</td>'
            f'</tr></table>'
        )

    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="border:1px solid {CARD_BORDER};border-radius:16px;border-collapse:separate;'
        f'overflow:hidden;background:#ffffff;">'
        f'{_card_header("Your preferences", reg_id)}'
        f'<tr><td style="padding:22px 22px 20px;background:#ffffff;">'
        f'<div style="font-family:{FONT};font-size:14px;font-weight:700;color:{GREEN};margin:0 0 8px;">'
        f'Committee preference 1</div>'
        f'{_field("Committee", comm1)}'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;"><tr>'
        f'<td width="50%" valign="top" style="padding:0 5px 0 0;">{_field("Portfolio preference 1", p1)}</td>'
        f'<td width="50%" valign="top" style="padding:0 0 0 5px;">{_field("Portfolio preference 2", p2)}</td>'
        f'</tr></table>'
        f'{second}'
        f'<div style="font-family:{FONT};font-size:12px;line-height:1.5;color:{MUTED};margin-top:16px;">'
        f'A <strong style="color:{MUTED};">portfolio</strong> is the country, person or role you represent.</div>'
        f'</td></tr></table>'
    )


def _allotment_card(ctx, reg_id):
    committee = ctx.get("allotted_committee") or "\u2014"
    portfolio = ctx.get("allotted_portfolio") or "\u2014"
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="border:1px solid {CARD_BORDER};border-radius:16px;border-collapse:separate;'
        f'overflow:hidden;background:#ffffff;">'
        f'{_card_header("Your allotment", reg_id)}'
        f'<tr><td align="center" style="padding:24px 22px;background:#ffffff;">'
        f'<div style="font-family:{FONT};font-size:12px;line-height:1.3;color:{MUTED};">Your committee</div>'
        f'<div style="font-family:{FONT};font-size:21px;line-height:1.35;font-weight:700;color:{NAVY};'
        f'margin-top:4px;">{e(committee)}</div>'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="margin-top:18px;background:{LIGHT_GREEN};border:2px solid {LIME};border-radius:14px;'
        f'border-collapse:separate;">'
        f'<tr><td align="center" style="padding:18px 16px;">'
        f'<div style="font-family:{FONT};font-size:12px;line-height:1.3;color:{MUTED};">Your portfolio</div>'
        f'<div style="font-family:{SERIF};font-size:30px;line-height:1.25;font-weight:700;color:{NAVY};'
        f'margin-top:4px;">{e(portfolio)}</div>'
        f'</td></tr></table>'
        f'</td></tr></table>'
    )


def _steps(title, items):
    rows = []
    for index, (heading, description) in enumerate(items, 1):
        rows.append(
            f'<tr>'
            f'<td width="34" valign="top" style="width:34px;padding:0 12px 16px 0;">'
            f'<div style="width:26px;height:26px;line-height:26px;text-align:center;border-radius:13px;'
            f'background:{GREEN};color:#ffffff;font-family:{FONT};font-size:13px;font-weight:700;">{index}</div>'
            f'</td>'
            f'<td valign="top" style="padding:0 0 16px;font-family:{FONT};">'
            f'<div style="font-size:15px;line-height:1.35;font-weight:700;color:{NAVY};">{e(heading)}</div>'
            f'<div style="font-size:15px;line-height:1.45;color:{TEXT};margin-top:2px;">{e(description)}</div>'
            f'</td></tr>'
        )
    return (
        f'<div style="font-family:{SERIF};font-size:24px;line-height:1.25;font-weight:700;color:{NAVY};'
        f'margin:0 0 14px;">{e(title)}</div>'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{"".join(rows)}</table>'
    )


def _event_cards(dates, venue):
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
        f'<td width="50%" valign="top" style="padding:0 6px 0 0;">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:{LIGHT_GREEN};border-radius:12px;border-collapse:separate;">'
        f'<tr><td style="padding:14px 16px;font-family:{FONT};">'
        f'<div style="font-size:11px;line-height:1.3;color:{MUTED};">Dates (tentative)</div>'
        f'<div style="font-size:14px;line-height:1.35;font-weight:700;color:{NAVY};margin-top:4px;">{e(dates)}</div>'
        f'</td></tr></table></td>'
        f'<td width="50%" valign="top" style="padding:0 0 0 6px;">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:{LIGHT_GREEN};border-radius:12px;border-collapse:separate;">'
        f'<tr><td style="padding:14px 16px;font-family:{FONT};">'
        f'<div style="font-size:11px;line-height:1.3;color:{MUTED};">Venue</div>'
        f'<div style="font-size:14px;line-height:1.35;font-weight:700;color:{NAVY};margin-top:4px;">{e(venue)}</div>'
        f'</td></tr></table></td>'
        f'</tr></table>'
    )


def _help_box(reg_id):
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="background:{LIGHT_BLUE};border:1px solid #D3E6F3;border-radius:14px;border-collapse:separate;">'
        f'<tr><td align="center" style="padding:20px 18px;font-family:{FONT};">'
        f'<div style="font-family:{SERIF};font-size:20px;line-height:1.3;font-weight:700;color:{NAVY};">'
        f'Need help? Just reply to this email.</div>'
        f'<div style="font-size:14px;line-height:1.5;color:{TEXT};margin-top:8px;">'
        f'Include your registration ID <strong style="color:{NAVY};">{e(reg_id)}</strong> '
        f'so we can find your details quickly.</div>'
        f'</td></tr></table>'
    )


def _footer(site, wa_number):
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="{NAVY}" '
        f'style="background:{NAVY};border-collapse:collapse;">'
        f'<tr><td align="center" style="padding:26px 24px 28px;font-family:{FONT};">'
        f'<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr>'
        f'<td style="padding:0 18px;font-size:13px;line-height:1.5;">'
        f'<a href="https://wa.me/{e(wa_number)}" target="_blank" '
        f'style="color:{LIME};font-weight:700;text-decoration:underline;">Chat on WhatsApp</a></td>'
        f'<td style="padding:0 18px;font-size:13px;line-height:1.5;">'
        f'<a href="{e(site)}" target="_blank" '
        f'style="color:#ffffff;font-weight:700;text-decoration:underline;">Visit website</a></td>'
        f'</tr></table>'
        f'<div style="font-size:12px;line-height:1.5;color:#C7D9E8;margin-top:16px;">'
        f'You received this email because you registered for KVAMUN 2027.</div>'
        f'</td></tr></table>'
    )


def _plain_preferences(ctx):
    lines = [
        "Your preferences:",
        f"Committee preference 1: {ctx.get('committee_preference') or '\u2014'}",
        f"Portfolio preference 1: {ctx.get('portfolio_preference') or '\u2014'}",
        f"Portfolio preference 2: {ctx.get('portfolio_preference_alt') or '\u2014'}",
    ]
    if ctx.get("committee_preference_2") or ctx.get("portfolio_preference_2"):
        lines += [
            "",
            f"Committee preference 2: {ctx.get('committee_preference_2') or '\u2014'}",
            f"Portfolio preference: {ctx.get('portfolio_preference_2') or '\u2014'}",
        ]
    return lines


def render_email(kind, *, site_url, name, reg_id, wa_number="919179583102", **ctx):
    """Render one of the two automatic emails.

    ctx may include: committee_preference, portfolio_preference, portfolio_preference_alt,
    committee_preference_2, portfolio_preference_2, allotted_committee, allotted_portfolio,
    event_dates, venue.
    """
    if kind not in KINDS:
        raise ValueError(f"Unknown email kind: {kind}")
    subject_tail, pill, preheader = KINDS[kind]
    subject = f"KVAMUN 2027 \u2014 {subject_tail}"
    site = site_url.rstrip("/")
    first = _first_name(name)
    dates = _format_event_dates(ctx.get("event_dates"))
    venue = (ctx.get("venue") or "Kaanger Valley Academy, Raipur").strip()

    if kind == "registration_received":
        headline = f"{first}, we\u2019ve got your registration!"
        intro = "Thank you for registering. Please check the preferences below."
        progress = _progress(1)
        card = _preferences_card(ctx, reg_id)
        steps = _steps("What to do now", [
            ("Check your preferences", "If anything is wrong, reply to this email."),
            ("Keep your registration ID", "You\u2019ll need it whenever you contact us."),
            ("Watch your inbox", "We\u2019ll email your committee and portfolio after allotment."),
        ])
    else:
        headline = f"{first}, your seat is confirmed!"
        intro = "You\u2019re fully registered for KVAMUN 2027. Here is your allotment."
        progress = _progress(2)
        card = _allotment_card(ctx, reg_id)
        steps = _steps("How to prepare", [
            ("Study your agenda", "Understand the main issue your committee will discuss."),
            ("Research your portfolio", "Note its position, interests and likely allies."),
            ("Draft an opening speech", "Keep it short and clear, and practise it aloud."),
        ])

    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff"><tr><td align="center" style="padding:0;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-collapse:collapse;font-family:{FONT};">
<tr><td>{_banner(site, pill)}</td></tr>
<tr><td style="padding:34px 40px 0;background:#ffffff;">
  <h1 style="margin:0 0 12px;font-family:{SERIF};font-size:30px;line-height:1.2;font-weight:700;color:{NAVY};">{e(headline)}</h1>
  <p style="margin:0 0 22px;font-family:{FONT};font-size:15px;line-height:1.55;color:{TEXT};">{e(intro)}</p>
  {progress}
</td></tr>
<tr><td style="padding:24px 40px 0;background:#ffffff;">{card}</td></tr>
<tr><td style="padding:28px 40px 0;background:#ffffff;">{steps}</td></tr>
<tr><td style="padding:22px 40px 0;background:#ffffff;">{_event_cards(dates, venue)}</td></tr>
<tr><td style="padding:18px 40px 30px;background:#ffffff;">{_help_box(reg_id)}</td></tr>
<tr><td>{_footer(site, wa_number)}</td></tr>
</table>
</td></tr></table></body></html>"""

    lines = [headline, "", f"Hello {first},", intro, "", f"Registration ID: {reg_id}"]
    if kind == "allotment_confirmed":
        lines += [
            "",
            f"Committee: {ctx.get('allotted_committee') or '\u2014'}",
            f"Portfolio: {ctx.get('allotted_portfolio') or '\u2014'}",
        ]
    else:
        lines += [""] + _plain_preferences(ctx)
    lines += [
        "",
        "What to do now:" if kind == "registration_received" else "How to prepare:",
    ]
    if kind == "registration_received":
        lines += [
            "1. Check your preferences \u2014 If anything is wrong, reply to this email.",
            "2. Keep your registration ID \u2014 You\u2019ll need it whenever you contact us.",
            "3. Watch your inbox \u2014 We\u2019ll email your committee and portfolio after allotment.",
        ]
    else:
        lines += [
            "1. Study your agenda \u2014 Understand the main issue your committee will discuss.",
            "2. Research your portfolio \u2014 Note its position, interests and likely allies.",
            "3. Draft an opening speech \u2014 Keep it short and clear, and practise it aloud.",
        ]
    lines += [
        "",
        f"Dates (tentative): {dates}",
        f"Venue: {venue}",
        "",
        "Need help? Just reply to this email.",
        f"Include your registration ID {reg_id} so we can find your details quickly.",
        "",
        f"Chat on WhatsApp: https://wa.me/{wa_number}",
        f"Visit website: {site}",
        "",
        "You received this email because you registered for KVAMUN 2027.",
    ]
    return subject, html, "\n".join(lines)
