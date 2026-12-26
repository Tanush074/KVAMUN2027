"""Admin Excel export: one workbook with registrations, allotments/attendance and campus ambassadors."""
from datetime import datetime, timedelta, timezone
import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

IST = timezone(timedelta(hours=5, minutes=30))

NAVY = "0B3D66"
GREEN = "5E9E22"
MUTED = "4A4E69"
TEXT = "1F2A44"
LINE = "DCE5EB"
LIGHT = "F4F9F9"
WHITE = "FFFFFF"

PAYMENT_STATUS_LABELS = {
    "unpaid": "Unpaid",
    "pending_verification": "Pending verification",
    "verified": "Verified",
    "rejected": "Rejected",
}
ALLOTMENT_STATUS_LABELS = {
    "none": "Not allotted",
    "allotted": "Allotted",
}

HEADER_FILL = PatternFill("solid", fgColor=NAVY)
SECTION_FILL = PatternFill("solid", fgColor="E8F3F8")
ALT_FILL = PatternFill("solid", fgColor=LIGHT)
HEADER_FONT = Font(name="Calibri", size=10.5, bold=True, color=WHITE)
BODY_FONT = Font(name="Calibri", size=10, color=TEXT)
BOLD_FONT = Font(name="Calibri", size=10.5, bold=True, color=NAVY)
MUTED_FONT = Font(name="Calibri", size=10, italic=True, color=MUTED)
THIN_BOTTOM = Border(bottom=Side(style="thin", color=LINE))
HEADER_ALIGN = Alignment(horizontal="left", vertical="center", wrap_text=True)
BODY_ALIGN = Alignment(horizontal="left", vertical="top", wrap_text=False)
WRAP_ALIGN = Alignment(horizontal="left", vertical="top", wrap_text=True)


def _ist_datetime(value):
    """Convert an ISO string/datetime to a naive IST datetime for Excel."""
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST).replace(tzinfo=None)


def _excel_value(value):
    if isinstance(value, datetime):
        return _ist_datetime(value)
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if value is None:
        return ""
    if isinstance(value, str) and value.startswith("="):
        # Never let a delegate-supplied value become an Excel formula.
        return "'" + value
    return value


def _status_label(value, labels):
    raw = str(value or "").strip()
    if not raw:
        return ""
    return labels.get(raw, raw.replace("_", " ").title())


def _display_len(value):
    if value is None or value == "":
        return 0
    if isinstance(value, datetime):
        return 20
    return len(str(value))


def _write_table(ws, headers, rows, wrap_columns=()):
    """Write a styled, filterable table starting at A1 and size its columns."""
    ws.sheet_view.showGridLines = False
    header_height = 30
    for col, header in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col, value=header)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = HEADER_ALIGN
        cell.border = THIN_BOTTOM
    ws.row_dimensions[1].height = header_height

    widths = [max(10, _display_len(header) + 2) for header in headers]
    for row_index, row in enumerate(rows, 2):
        striped = row_index % 2 == 0
        for col, raw in enumerate(row, 1):
            value = _excel_value(raw)
            cell = ws.cell(row=row_index, column=col, value=value)
            cell.font = BODY_FONT
            cell.alignment = WRAP_ALIGN if col in wrap_columns else BODY_ALIGN
            cell.border = THIN_BOTTOM
            if striped:
                cell.fill = ALT_FILL
            if isinstance(value, datetime):
                cell.number_format = "dd-mmm-yyyy hh:mm AM/PM"
            elif isinstance(value, (int, float)) and not isinstance(value, bool):
                cell.number_format = "#,##0"
            widths[col - 1] = max(widths[col - 1], min(_display_len(value) + 2, 46))

    for col, width in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(col)].width = min(width, 46)

    last_col = get_column_letter(len(headers))
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{last_col}{ws.max_row}"


def _registration_rows(regs):
    headers = [
        "Reg ID", "Registered At (IST)", "Full Name", "Email", "Phone",
        "Guardian Name", "Guardian Phone", "Institution", "KVA Student", "Referred By",
        "Committee Preference 1", "Portfolio Preference 1", "Portfolio Backup",
        "Committee Preference 2", "Portfolio Preference 2", "Discount Code",
        "Discount (INR)", "Fee Due (INR)", "Amount Due (INR)", "Payment Status",
        "UTR", "Payment Submitted At (IST)", "Verified At (IST)", "Verified By",
        "Reject Reason", "Waitlist", "Allotted Committee", "Allotted Portfolio",
        "Allotment Status", "Allotted At (IST)", "Allotted By", "Allotment Note",
        "Fully Registered", "Payment Screenshot URL", "Previous MUN Experience",
        "Agreed to Terms", "Terms Accepted At (IST)", "Registration Phase",
    ]
    rows = []
    for r in regs:
        rows.append([
            r.get("id", ""),
            r.get("created_at"),
            r.get("full_name", ""),
            r.get("email", ""),
            r.get("phone", ""),
            r.get("guardian_name", ""),
            r.get("guardian_phone", ""),
            r.get("institution", ""),
            bool(r.get("is_kva")),
            r.get("referred_by", ""),
            r.get("committee_preference", ""),
            r.get("portfolio_preference", ""),
            r.get("portfolio_preference_alt", ""),
            r.get("committee_preference_2", ""),
            r.get("portfolio_preference_2", ""),
            r.get("discount_code", ""),
            r.get("discount_applied", 0) or 0,
            r.get("fee_due", 0) or 0,
            r.get("amount_due", 0) or 0,
            _status_label(r.get("payment_status"), PAYMENT_STATUS_LABELS),
            r.get("utr", ""),
            r.get("payment_submitted_at"),
            r.get("verified_at"),
            r.get("verified_by", ""),
            r.get("reject_reason", ""),
            bool(r.get("waitlist")),
            r.get("allotted_committee", ""),
            r.get("allotted_portfolio", ""),
            _status_label(r.get("allotment_status"), ALLOTMENT_STATUS_LABELS),
            r.get("allotted_at"),
            r.get("allotted_by", ""),
            r.get("allotment_note", ""),
            bool(r.get("fully_registered")),
            r.get("payment_screenshot_url", ""),
            r.get("previous_mun_experience", ""),
            bool(r.get("agreed_to_terms")),
            r.get("terms_accepted_at"),
            r.get("fee_phase", ""),
        ])
    return headers, rows


def _allotment_rows(regs):
    headers = [
        "S.No", "Reg ID", "Full Name", "Email", "Phone", "Institution", "KVA Student",
        "Committee", "Portfolio", "Payment Status", "Allotment Status",
        "Allotted At (IST)", "Allotted By", "Allotment Note", "Present (Y/N)", "Remarks",
    ]
    allotted = [r for r in regs if r.get("allotment_status") == "allotted"]
    allotted.sort(key=lambda r: (
        (r.get("allotted_committee") or "").lower(),
        (r.get("allotted_portfolio") or "").lower(),
        (r.get("full_name") or "").lower(),
    ))
    rows = []
    for index, r in enumerate(allotted, 1):
        rows.append([
            index,
            r.get("id", ""),
            r.get("full_name", ""),
            r.get("email", ""),
            r.get("phone", ""),
            r.get("institution", ""),
            bool(r.get("is_kva")),
            r.get("allotted_committee", ""),
            r.get("allotted_portfolio", ""),
            _status_label(r.get("payment_status"), PAYMENT_STATUS_LABELS),
            _status_label(r.get("allotment_status"), ALLOTMENT_STATUS_LABELS),
            r.get("allotted_at"),
            r.get("allotted_by", ""),
            r.get("allotment_note", ""),
            "",
            "",
        ])
    return headers, rows


def _ambassador_rows(ambassadors):
    headers = [
        "S.No", "Application ID", "Applied At (IST)", "Full Name", "Grade", "School",
        "Phone", "Email", "Experience", "Why Join",
    ]
    rows = []
    for index, c in enumerate(ambassadors, 1):
        rows.append([
            index,
            c.get("id", ""),
            c.get("created_at"),
            c.get("full_name", ""),
            c.get("grade", ""),
            c.get("school", ""),
            c.get("phone", ""),
            c.get("email", ""),
            c.get("experience", ""),
            c.get("why_join", ""),
        ])
    return headers, rows


def _summary_sheet(wb, regs, ambassadors, portfolios, event_dates, event_venue):
    ws = wb.active
    ws.title = "Summary"
    ws.sheet_properties.tabColor = NAVY
    ws.sheet_view.showGridLines = False
    for col, width in zip("ABCDE", (36, 16, 16, 16, 16)):
        ws.column_dimensions[col].width = width

    ws["A1"] = "KVAMUN 2027 - Registration & Allotment Export"
    ws["A1"].font = Font(name="Calibri", size=16, bold=True, color=NAVY)
    ws.merge_cells("A1:E1")
    ws.row_dimensions[1].height = 26

    generated = datetime.now(IST).strftime("%d %b %Y, %I:%M %p IST")
    ws["A2"] = f"Generated: {generated}"
    ws["A2"].font = MUTED_FONT
    ws["A3"] = f"Event: {event_dates}  |  Venue: {event_venue}"
    ws["A3"].font = MUTED_FONT

    payments = [r.get("payment_status") or "unpaid" for r in regs]
    allotted_count = sum(1 for r in regs if r.get("allotment_status") == "allotted")
    overview = [
        ("Total registrations", len(regs)),
        ("Payment verified", payments.count("verified")),
        ("Pending verification", payments.count("pending_verification")),
        ("Rejected", payments.count("rejected")),
        ("Unpaid", payments.count("unpaid")),
        ("Allotted", allotted_count),
        ("Fully registered (verified + allotted)", sum(1 for r in regs if r.get("fully_registered"))),
        ("Waitlisted", sum(1 for r in regs if r.get("waitlist"))),
        ("Campus ambassador applications", len(ambassadors)),
    ]

    row = 5
    for col, header in enumerate(("Overview", "Count"), 1):
        cell = ws.cell(row=row, column=col, value=header)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = HEADER_ALIGN
    ws.row_dimensions[row].height = 22
    for label, count in overview:
        row += 1
        label_cell = ws.cell(row=row, column=1, value=label)
        label_cell.font = BODY_FONT
        label_cell.border = THIN_BOTTOM
        count_cell = ws.cell(row=row, column=2, value=count)
        count_cell.font = BOLD_FONT
        count_cell.alignment = Alignment(horizontal="left")
        count_cell.number_format = "#,##0"
        count_cell.border = THIN_BOTTOM

    capacity = {}
    for p in portfolios or []:
        if not p.get("active", True):
            continue
        committee = p.get("committee") or ""
        capacity[committee] = capacity.get(committee, 0) + int(p.get("slots") or 0)
    allotted_by_committee = {}
    for r in regs:
        if r.get("allotment_status") == "allotted":
            committee = r.get("allotted_committee") or ""
            allotted_by_committee[committee] = allotted_by_committee.get(committee, 0) + 1
    committees = sorted(set(capacity) | set(allotted_by_committee), key=str.lower)

    row += 2
    ws.cell(row=row, column=1, value="Committee Breakdown").font = Font(
        name="Calibri", size=12, bold=True, color=NAVY
    )
    row += 1
    for col, header in enumerate(("Committee", "Capacity", "Allotted", "Remaining"), 1):
        cell = ws.cell(row=row, column=col, value=header)
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = HEADER_ALIGN
    ws.row_dimensions[row].height = 22
    for committee in committees:
        row += 1
        cap = int(capacity.get(committee, 0))
        used = int(allotted_by_committee.get(committee, 0))
        values = (committee, cap, used, max(cap - used, 0))
        for col, value in enumerate(values, 1):
            cell = ws.cell(row=row, column=col, value=value)
            cell.font = BODY_FONT
            cell.border = THIN_BOTTOM
            if col > 1:
                cell.number_format = "#,##0"

    row += 2
    note = ws.cell(
        row=row, column=1,
        value="The Allotments & Attendance sheet is sorted by committee and portfolio, with blank "
              "Present (Y/N) and Remarks columns for check-in.",
    )
    note.font = MUTED_FONT


def build_admin_workbook(regs, ambassadors, portfolios, event_dates="", event_venue=""):
    """Return an .xlsx workbook as bytes with Summary, Registrations, Allotments & Attendance, and CA sheets."""
    ordered_regs = sorted(
        regs or [],
        key=lambda r: r.get("created_at").isoformat() if hasattr(r.get("created_at"), "isoformat")
        else str(r.get("created_at") or ""),
        reverse=True,
    )
    ordered_ambassadors = sorted(
        ambassadors or [],
        key=lambda c: c.get("created_at").isoformat() if hasattr(c.get("created_at"), "isoformat")
        else str(c.get("created_at") or ""),
        reverse=True,
    )

    wb = Workbook()
    _summary_sheet(wb, ordered_regs, ordered_ambassadors, portfolios, event_dates or "", event_venue or "")

    registrations_ws = wb.create_sheet("Registrations")
    registrations_ws.sheet_properties.tabColor = GREEN
    headers, rows = _registration_rows(ordered_regs)
    wrap_cols = {
        headers.index(h) + 1
        for h in ("Payment Screenshot URL", "Previous MUN Experience", "Allotment Note", "Reject Reason")
    }
    _write_table(registrations_ws, headers, rows, wrap_columns=wrap_cols)

    allotment_ws = wb.create_sheet("Allotments & Attendance")
    allotment_ws.sheet_properties.tabColor = "B45309"
    headers, rows = _allotment_rows(ordered_regs)
    _write_table(allotment_ws, headers, rows, wrap_columns={headers.index("Allotment Note") + 1})

    ambassadors_ws = wb.create_sheet("Campus Ambassadors")
    ambassadors_ws.sheet_properties.tabColor = "1D9BD8"
    headers, rows = _ambassador_rows(ordered_ambassadors)
    wrap_cols = {headers.index("Experience") + 1, headers.index("Why Join") + 1}
    _write_table(ambassadors_ws, headers, rows, wrap_columns=wrap_cols)

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
