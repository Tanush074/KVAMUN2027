import { useEffect, useState } from "react";
import axios from "axios";
import { useSearchParams } from "react-router-dom";
import {
  Lock, Loader2, RefreshCw, Users, Megaphone, Download, Plus, Trash2,
  Pencil, Save, X, FileDown, Upload, Image, Search,
  Mail, Send, ChevronRight, Filter, Info,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { API } from "@/lib/site";
import { useTimedMessage } from "@/lib/useTimedMessage";
import DiscountCodes from "@/pages/DiscountCodes";
import FeePhaseSettings from "@/pages/FeePhaseSettings";


const th = "px-4 py-2 text-left text-xs uppercase tracking-widest text-[#4A4E69] whitespace-nowrap";
const td = "px-4 py-3 text-sm text-[#0B3D66] whitespace-nowrap";
const regTh = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-[#4A4E69] whitespace-nowrap";
const regTd = "px-3 py-3 align-top text-sm text-[#0B3D66]";
const PAYMENT_STATUS_LABELS = {
  unpaid: "Unpaid",
  pending_verification: "Pending",
  verified: "Verified",
  rejected: "Rejected",
};

const fmt = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const downloadCsv = (filename, headers, rows) => {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  saveBlob(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), filename);
};

// Minimal RFC4180-style CSV reader (comma separated, quoted cells, CRLF safe).
const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 1; } else { quoted = false; }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell); cell = "";
    } else if (ch === "\n") {
      row.push(cell); rows.push(row); row = []; cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
};

// FastAPI returns a string for HTTPException and an array for pydantic 422s.
const errorDetail = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0];
    if (typeof first === "string") return first;
    const field = (first?.loc || []).filter((part) => part !== "body").join(".");
    if (first?.msg) return field ? `${field}: ${first.msg}` : first.msg;
  }
  return fallback;
};

export default function Admin() {
  const [params] = useSearchParams();
  const urlKey = params.get("key") || "";
  const [key, setKey] = useState(urlKey || sessionStorage.getItem("admin_key") || "");
  const [authed, setAuthed] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [delegates, setDelegates] = useState(null);
  const [ambassadors, setAmbassadors] = useState(null);

  // Portfolios tab
  const [portfolios, setPortfolios] = useState([]);
  const [pfLoading, setPfLoading] = useState(false);
  const [pfError, setPfError] = useState("");
  const [pfNotice, setPfNotice, pfNoticeKey] = useTimedMessage();
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: "", slots: 1, active: true, status: "available" });
  const [newPf, setNewPf] = useState({ committee: "", group: "", name: "", slots: 1 });
  const [bulkText, setBulkText] = useState("");
  const [bulkMode, setBulkMode] = useState("append");
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFileName, setBulkFileName] = useState("");

  // Payments tab
  const [payments, setPayments] = useState([]);
  const [paymentsFilter, setPaymentsFilter] = useState("all");
  const [, setPaymentsLoading] = useState(false);
  const [paymentsStats, setPaymentsStats] = useState({ total: 0, pending: 0, verified: 0, rejected: 0 });
  const [exporting, setExporting] = useState("");
  const [editingUtrId, setEditingUtrId] = useState(null);
  const [utrDraft, setUtrDraft] = useState("");
  const [utrSaving, setUtrSaving] = useState(false);

  // Registrations search/filter and selection
  const [regSearch, setRegSearch] = useState("");
  const [regPaymentFilter, setRegPaymentFilter] = useState("all");
  const [selectedRegs, setSelectedRegs] = useState(() => new Set());
  const [activeTab, setActiveTab] = useState("responses");

  const PAYMENT_STATUS_COLORS = {
    unpaid: "bg-[#F4F9F9] text-[#4A4E69] border border-[#E5E5E5]",
    pending_verification: "bg-[#B45309]/10 text-[#92400E] border border-[#B45309]/30",
    verified: "bg-[#5E9E22]/10 text-[#3F7014] border border-[#5E9E22]/30",
    rejected: "bg-red-50 text-red-600 border border-red-100",
  };

  // Interactive committee/portfolio builder
  const [builderOpen, setBuilderOpen] = useState(false);
  const [newCommitteeName, setNewCommitteeName] = useState("");
  const [committeeMembers, setCommitteeMembers] = useState([]);
  const [memberInput, setMemberInput] = useState("");
  const [memberSlots, setMemberSlots] = useState(1);

  const STATUS_COLORS = {
    available: "bg-[#5E9E22]/10 text-[#3F7014] border-[#5E9E22]/30",
    reserved: "bg-[#B45309]/10 text-[#92400E] border-[#B45309]/30",
    allotted: "bg-[#DC2626]/10 text-[#991B1B] border-[#DC2626]/30",
    inactive: "bg-[#4A4E69]/10 text-[#4A4E69] border-[#4A4E69]/30",
  };

  const STATUS_LABELS = {
    available: "Available",
    reserved: "Reserved",
    allotted: "Allotted",
    inactive: "Inactive",
  };

  // ---------------- Allotment tab state ----------------
  const [allotmentStats, setAllotmentStats] = useState(null);
  const [allotmentQueue, setAllotmentQueue] = useState([]);
  const [allotmentAvailability, setAllotmentAvailability] = useState({}); // committee -> { [portfolioName]: portfolio }
  const [allotmentCommittees, setAllotmentCommittees] = useState([]);
  const [allotmentFilter, setAllotmentFilter] = useState("awaiting");
  const [allotmentCommittee, setAllotmentCommittee] = useState("");
  const [allotmentManualPortfolio, setAllotmentManualPortfolio] = useState("");
  const [allotmentNote, setAllotmentNote] = useState("");
  const [allotmentSearch, setAllotmentSearch] = useState("");
  const [selectedReg, setSelectedReg] = useState(null);
  const [allotmentLoading, setAllotmentLoading] = useState(false);
  const [allotmentConfirmLoading, setAllotmentConfirmLoading] = useState(false);
  const [allotmentError, setAllotmentError] = useState("");
  const [allotmentNotice, setAllotmentNotice, allotmentNoticeKey] = useTimedMessage();

  // ---------------- Emails sub-section state ----------------
  const [emailLog, setEmailLog] = useState([]);
  const [emailLogStatus, setEmailLogStatus] = useState("");
  const [emailLogLoading, setEmailLogLoading] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [testEmailLoading, setTestEmailLoading] = useState(false);
  const [emailNotice, setEmailNotice, emailNoticeKey] = useTimedMessage();
  const [emailError, setEmailError] = useState("");

  const load = async (k) => {
    setLoading(true);
    setError("");
    try {
      const headers = { "x-admin-key": k };
      const [regs, cas, payRes, statsRes] = await Promise.all([
        axios.get(`${API}/registrations`, { headers, params: { limit: 2000 } }),
        axios.get(`${API}/campus-ambassadors`, { headers, params: { limit: 2000 } }),
        axios.get(`${API}/admin/payments`, { headers }),
        axios.get(`${API}/admin/allotment/stats`, { headers }),
      ]);
      setDelegates(regs.data);
      setAmbassadors(cas.data);
      setPayments(payRes.data);
      setAuthed(true);
      sessionStorage.setItem("admin_key", k);
      // Compute stats
      const data = payRes.data || [];
      setPaymentsStats({
        total: data.length,
        pending: data.filter((r) => r.payment_status === "unpaid" || r.payment_status === "pending_verification").length,
        verified: data.filter((r) => r.payment_status === "verified").length,
        rejected: data.filter((r) => r.payment_status === "rejected").length,
      });
      setAllotmentStats(statsRes.data || null);
      setAllotmentCommittees((statsRes.data?.committees || []).map((c) => c.committee));
    } catch (err) {
      const status = err?.response?.status;
      if (status === 403 || status === 401) {
        setError("Wrong admin key");
        sessionStorage.removeItem("admin_key");
      } else {
        setError("Could not reach the server. Check that the backend is running, then try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const loadPayments = async (k = key, status = paymentsFilter) => {
    setPaymentsLoading(true);
    try {
      const headers = { "x-admin-key": k };
      const { data } = await axios.get(`${API}/admin/payments`, { headers, params: status ? { status } : {} });
      setPayments(data);
    } catch {
      setPaymentsLoading(false);
    } finally {
      setPaymentsLoading(false);
    }
  };

  // Auto-login when the key arrives in the link (…/admin?key=KVAMUN2027)
  useEffect(() => {
    if (urlKey && !authed) {
      load(urlKey);
      // keep the key out of the address bar / browser history / screenshots
      window.history.replaceState(null, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey]);

  const loadPortfolios = async (k = key) => {
    if (!k) return;
    setPfLoading(true);
    setPfError("");
    try {
      const { data } = await axios.get(`${API}/admin/portfolios`, {
        headers: { "x-admin-key": k },
      });
      setPortfolios(Array.isArray(data) ? data : []);
    } catch (err) {
      setPfError(errorDetail(err, "Could not load portfolios"));
    } finally {
      setPfLoading(false);
    }
  };

  useEffect(() => {
    if (authed) loadPortfolios(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed]);

  const flash = (message) => {
    setPfNotice(message || "");
    setPfError("");
  };

  const fail = (err, fallback) => {
    setPfNotice("");
    setPfError(errorDetail(err, fallback));
  };

  const downloadAdminExport = async (format) => {
    setExporting(format);
    try {
      const response = await axios.get(`${API}/admin/registrations.${format}`, {
        headers: { "x-admin-key": key },
        responseType: "blob",
      });
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = format === "xlsx"
        ? `kvamun-2027-master-export-${stamp}.xlsx`
        : `kvamun-2027-registrations-${stamp}.csv`;
      saveBlob(response.data, filename);
      flash(format === "xlsx" ? "Excel workbook downloaded." : "Registrations CSV downloaded.");
    } catch (err) {
      fail(err, format === "xlsx" ? "Could not download the Excel workbook" : "Could not download the CSV");
    } finally {
      setExporting("");
    }
  };

  const startEdit = (portfolio) => {
    setEditingId(portfolio.id);
    setEditDraft({
      name: portfolio.name,
      slots: portfolio.slots,
      active: portfolio.active,
      status: portfolio.status,
    });
    setPfError("");
  };

  const addPortfolio = async (event) => {
    event.preventDefault();
    setPfError("");
    setPfNotice("");
    try {
      await axios.post(
        `${API}/admin/portfolios`,
        {
          committee: newPf.committee.trim(),
          group: newPf.group.trim(),
          name: newPf.name.trim(),
          slots: Number(newPf.slots) || 1,
          active: true,
        },
        { headers: { "x-admin-key": key } }
      );
      flash(`Added “${newPf.name.trim()}”.`);
      setNewPf((current) => ({ ...current, name: "" }));
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not add portfolio");
    }
  };

  const saveEdit = async (portfolio) => {
    setPfError("");
    setPfNotice("");
    const payload = {
      name: editDraft.name.trim(),
      slots: Number(editDraft.slots) || 1,
      active: editDraft.active,
    };
    // Only send status when the admin actually changed it, so editing another
    // field does not turn an auto-synced status into a manual override.
    if (editDraft.status !== portfolio.status) {
      payload.status = editDraft.status;
    }
    try {
      await axios.put(
        `${API}/admin/portfolios/${portfolio.id}`,
        payload,
        { headers: { "x-admin-key": key } }
      );
      setEditingId(null);
      flash("Portfolio updated.");
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not update portfolio");
    }
  };

  const togglePortfolio = async (portfolio) => {
    setPfError("");
    setPfNotice("");
    try {
      await axios.put(
        `${API}/admin/portfolios/${portfolio.id}`,
        { active: !portfolio.active },
        { headers: { "x-admin-key": key } }
      );
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not change portfolio status");
    }
  };

  const updatePortfolioStatus = async (portfolio, status) => {
    setPfError("");
    setPfNotice("");
    try {
      await axios.put(
        `${API}/admin/portfolios/${portfolio.id}`,
        { status },
        { headers: { "x-admin-key": key } }
      );
      flash(`“${portfolio.name}” marked as ${STATUS_LABELS[status]}.`);
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not update portfolio status");
    }
  };

  const deleteRegistration = async (registrationId, name) => {
    if (!window.confirm(`Delete registration for “${name}”? This cannot be undone.`)) return;
    setPfError("");
    setPfNotice("");
    try {
      await axios.delete(`${API}/registrations/${registrationId}`, {
        headers: { "x-admin-key": key },
      });
      setSelectedRegs((prev) => {
        const next = new Set(prev);
        next.delete(registrationId);
        return next;
      });
      flash(`Registration for “${name}” deleted.`);
      load(key);
      loadPortfolios(key);
    } catch (err) {
      fail(err, "Could not delete registration");
    }
  };

  const toggleRegSelection = (registrationId) => {
    setSelectedRegs((prev) => {
      const next = new Set(prev);
      if (next.has(registrationId)) next.delete(registrationId);
      else next.add(registrationId);
      return next;
    });
  };

  const toggleGroupSelection = (rows, checked) => {
    setSelectedRegs((prev) => {
      const next = new Set(prev);
      rows.forEach((row) => {
        if (checked) next.add(row.id);
        else next.delete(row.id);
      });
      return next;
    });
  };

  const deleteSelectedRegs = async () => {
    const ids = Array.from(selectedRegs);
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} registration${ids.length === 1 ? "" : "s"}? This cannot be undone.`)) return;
    setPfError("");
    setPfNotice("");
    const results = await Promise.allSettled(
      ids.map((id) => axios.delete(`${API}/registrations/${id}`, { headers: { "x-admin-key": key } }))
    );
    const failed = results.filter((result) => result.status === "rejected").length;
    setSelectedRegs(new Set());
    await load(key);
    loadPortfolios(key);
    if (failed) {
      setPfNotice("");
      setPfError(`${failed} registration${failed === 1 ? "" : "s"} could not be deleted.`);
    } else {
      flash(`${ids.length} registration${ids.length === 1 ? "" : "s"} deleted.`);
    }
  };

  const deleteCampusAmbassador = async (ambassadorId, name) => {
    if (!window.confirm(`Delete application for “${name}”? This cannot be undone.`)) return;
    setPfError("");
    setPfNotice("");
    try {
      await axios.delete(`${API}/campus-ambassadors/${ambassadorId}`, {
        headers: { "x-admin-key": key },
      });
      flash(`Application for “${name}” deleted.`);
      load(key);
    } catch (err) {
      fail(err, "Could not delete application");
    }
  };

  const verifyPayment = async (regId) => {
    setPfError("");
    setPfNotice("");
    try {
      await axios.post(`${API}/admin/payments/${regId}/verify`, {}, { headers: { "x-admin-key": key } });
      flash("Payment verified.");
      load(key);
      loadPayments(key, paymentsFilter);
    } catch (err) {
      fail(err, "Could not verify payment");
    }
  };

  const rejectPayment = async (regId, reason) => {
    setPfError("");
    setPfNotice("");
    try {
      await axios.post(`${API}/admin/payments/${regId}/reject`, { reason: (reason || "").trim() || null }, { headers: { "x-admin-key": key } });
      flash("Payment rejected.");
      load(key);
      loadPayments(key, paymentsFilter);
      loadPortfolios(key);
    } catch (err) {
      fail(err, "Could not reject payment");
    }
  };

  const saveManualUtr = async (regId) => {
    const utr = utrDraft.replace(/\D/g, "");
    if (!/^\d{12}$/.test(utr)) {
      fail({ response: { data: { detail: "UTR must be exactly 12 digits." } } }, "Could not record UTR");
      return;
    }
    setUtrSaving(true);
    setPfError("");
    setPfNotice("");
    try {
      await axios.post(
        `${API}/admin/payments/${regId}/record-utr`,
        { utr },
        { headers: { "x-admin-key": key } }
      );
      setEditingUtrId(null);
      setUtrDraft("");
      flash("UTR recorded — payment marked verified.");
      load(key);
      loadPayments(key, paymentsFilter);
      loadPortfolios(key);
    } catch (err) {
      fail(err, "Could not record UTR");
    } finally {
      setUtrSaving(false);
    }
  };

  // ---------------- Allotment helpers ----------------

  const loadAllotmentQueue = async () => {
    if (!key) return;
    setAllotmentLoading(true);
    setAllotmentError("");
    try {
      const params = { status: allotmentFilter };
      if (allotmentCommittee) params.committee = allotmentCommittee;
      if (allotmentSearch) params.q = allotmentSearch;
      const { data } = await axios.get(`${API}/admin/allotment/queue`, { headers: { "x-admin-key": key }, params });
      setAllotmentQueue(Array.isArray(data.registrations) ? data.registrations : []);
    } catch (err) {
      setAllotmentError(errorDetail(err, "Could not load allotment queue"));
    } finally {
      setAllotmentLoading(false);
    }
  };

  const loadAllotmentAvailability = async (committee) => {
    if (!key || !committee) return;
    try {
      const { data } = await axios.get(`${API}/admin/allotment/availability`, { headers: { "x-admin-key": key }, params: { committee } });
      const map = {};
      (data.portfolios || []).forEach((p) => { map[p.name] = p; });
      setAllotmentAvailability((prev) => ({ ...prev, [committee]: map }));
    } catch (err) {
      setAllotmentError(errorDetail(err, "Could not load availability"));
    }
  };

  const availabilityFor = (committee, portfolio) => {
    if (!committee || !portfolio) return null;
    return (allotmentAvailability[committee] || {})[portfolio] || null;
  };

  const selectDelegate = (reg) => {
    setSelectedReg(reg);
    setAllotmentError("");
    setAllotmentNotice("");
    // Pre-load availability for this delegate's preference committees
    [reg.committee_preference, reg.committee_preference_2].forEach((c) => {
      if (c) loadAllotmentAvailability(c);
    });
  };

  const confirmAllotment = async (committee, portfolio, note) => {
    if (!selectedReg) return;
    setAllotmentConfirmLoading(true);
    setAllotmentError("");
    try {
      await axios.post(
        `${API}/admin/allotment/${selectedReg.id}`,
        { committee, portfolio, note },
        { headers: { "x-admin-key": key } },
      );
      setAllotmentNotice("Allotted — confirmation email sent.");
      setSelectedReg(null);
      setAllotmentConfirmLoading(false);
      load(key);
      loadAllotmentQueue();
      loadPortfolios(key);
    } catch (err) {
      setAllotmentError(errorDetail(err, "Could not allot portfolio"));
      // Refresh availability in case slots changed
      if (selectedReg) loadAllotmentAvailability(selectedReg.allotted_committee || "");
    } finally {
      setAllotmentConfirmLoading(false);
    }
  };

  const revokeAllotment = async (regId) => {
    if (!window.confirm("Revoke this allotment? The delegate will lose their seat.")) return;
    setAllotmentConfirmLoading(true);
    setAllotmentError("");
    try {
      await axios.delete(`${API}/admin/allotment/${regId}`, { headers: { "x-admin-key": key } });
      setAllotmentNotice("Allotment revoked.");
      setSelectedReg(null);
      load(key);
      loadAllotmentQueue();
      loadPortfolios(key);
    } catch (err) {
      setAllotmentError(errorDetail(err, "Could not revoke allotment"));
    } finally {
      setAllotmentConfirmLoading(false);
    }
  };

  const resendAllotmentEmail = async (regId) => {
    setAllotmentConfirmLoading(true);
    setAllotmentError("");
    try {
      await axios.post(`${API}/admin/registrations/${regId}/resend`, { type: "allotment_confirmed" }, { headers: { "x-admin-key": key } });
      setAllotmentNotice("Confirmation email resent.");
    } catch (err) {
      setAllotmentError(errorDetail(err, "Could not resend email"));
    } finally {
      setAllotmentConfirmLoading(false);
    }
  };

  // ---------------- Emails sub-section helpers ----------------

  const loadEmailLog = async () => {
    if (!key) return;
    setEmailLogLoading(true);
    setEmailError("");
    try {
      const params = { limit: 100 };
      if (emailLogStatus) params.status = emailLogStatus;
      const { data } = await axios.get(`${API}/admin/email-log`, { headers: { "x-admin-key": key }, params });
      setEmailLog(Array.isArray(data.logs) ? data.logs : []);
    } catch (err) {
      setEmailError(errorDetail(err, "Could not load email log"));
    } finally {
      setEmailLogLoading(false);
    }
  };

  const sendTestEmail = async () => {
    if (!testEmail.trim()) { setEmailError("Enter an email address."); return; }
    setTestEmailLoading(true);
    setEmailError("");
    setEmailNotice("");
    try {
      await axios.post(`${API}/admin/email/test`, { to: testEmail.trim() }, { headers: { "x-admin-key": key } });
      setEmailNotice(`Test email sent to ${testEmail}.`);
      setTestEmail("");
      loadEmailLog();
    } catch (err) {
      setEmailError(errorDetail(err, "Test email failed"));
    } finally {
      setTestEmailLoading(false);
    }
  };

  const deletePortfolio = async (portfolio) => {
    if (!window.confirm(`Delete “${portfolio.name}” from ${portfolio.committee}?`)) return;
    setPfError("");
    setPfNotice("");
    try {
      await axios.delete(`${API}/admin/portfolios/${portfolio.id}`, {
        headers: { "x-admin-key": key },
      });
      flash(`Deleted “${portfolio.name}”.`);
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not delete portfolio");
    }
  };

  const addMember = () => {
    const name = memberInput.trim();
    if (!name) return;
    if (committeeMembers.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      setPfError("This member is already in the list.");
      return;
    }
    setCommitteeMembers([...committeeMembers, { name, slots: Number(memberSlots) || 1 }]);
    setMemberInput("");
    setMemberSlots(1);
  };

  const removeMember = (index) => {
    setCommitteeMembers(committeeMembers.filter((_, i) => i !== index));
  };

  const submitBuilder = async () => {
    const committee = newCommitteeName.trim();
    if (!committee) {
      setPfError("Committee name is required.");
      return;
    }
    if (!committeeMembers.length) {
      setPfError("Add at least one member/portfolio.");
      return;
    }
    setBulkBusy(true);
    setPfError("");
    setPfNotice("");
    try {
      const payload = committeeMembers.map((m, i) => ({
        committee,
        group: "Members",
        name: m.name,
        slots: m.slots,
        active: true,
        status: "available",
        order: i + 1,
      }));
      await axios.post(`${API}/admin/portfolios/bulk`, payload, {
        headers: { "x-admin-key": key, "Content-Type": "application/json" },
        params: { mode: "append" },
      });
      flash(`Created committee “${committee}” with ${committeeMembers.length} portfolios.`);
      setBuilderOpen(false);
      setNewCommitteeName("");
      setCommitteeMembers([]);
      setMemberInput("");
      setMemberSlots(1);
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not create committee");
    } finally {
      setBulkBusy(false);
    }
  };

  const downloadTemplate = async () => {
    setPfError("");
    try {
      const response = await axios.get(`${API}/admin/portfolios/template.csv`, {
        headers: { "x-admin-key": key },
        responseType: "blob",
      });
      const url = URL.createObjectURL(response.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = "portfolios-template.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      fail(err, "Could not download the template");
    }
  };

  const onCsvFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBulkText(text);
    setBulkFileName(file.name);
    setBulkPreview(null);
    setBulkResult(null);
    setPfError("");
    event.target.value = "";
  };

  const buildBulkPreview = () => {
    const text = bulkText.replace(/^\uFEFF/, "").trim();
    setBulkResult(null);
    setPfError("");
    if (!text) {
      setBulkPreview({ rows: [], errors: [{ row: 0, error: "Paste CSV/JSON or upload a file first." }] });
      return;
    }
    const rawRows = [];
    const errors = [];
    if (text.startsWith("[") || text.startsWith("{")) {
      try {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : parsed?.rows || parsed?.portfolios;
        if (!Array.isArray(list)) throw new Error("JSON must be an array of objects.");
        list.forEach((item, index) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            errors.push({ row: index + 1, error: "Row must be an object." });
          } else {
            rawRows.push({ row: index + 1, data: item });
          }
        });
      } catch (err) {
        errors.push({ row: 0, error: err.message || "Invalid JSON." });
      }
    } else {
      const cells = parseCsv(text);
      if (!cells.length) {
        errors.push({ row: 0, error: "CSV is empty." });
      } else {
        const header = cells[0].map((cell) => String(cell).trim().toLowerCase());
        const hasHeader = header.includes("committee") && header.includes("name");
        const columns = hasHeader ? header : ["committee", "group", "name", "slots", "active"];
        const body = hasHeader ? cells.slice(1) : cells;
        const missing = ["committee", "group", "name"].filter((field) => !columns.includes(field));
        if (missing.length) {
          errors.push({ row: 1, error: `Missing column(s): ${missing.join(", ")}` });
        } else {
          body.forEach((cellsRow, index) => {
            if (!cellsRow.some((cell) => String(cell).trim() !== "")) return;
            const data = {};
            columns.forEach((column, columnIndex) => {
              if (column && columnIndex < cellsRow.length) data[column] = cellsRow[columnIndex];
            });
            rawRows.push({ row: index + (hasHeader ? 2 : 1), data });
          });
        }
      }
    }

    const rows = rawRows.map(({ row, data }) => {
      const committee = String(data.committee ?? "").trim();
      const group = String(data.group ?? "").trim();
      const name = String(data.name ?? "").trim();
      const slotsText = data.slots === undefined || data.slots === null ? "" : String(data.slots).trim();
      const slots = slotsText === "" ? 1 : Number(slotsText);
      const activeText = data.active === undefined || data.active === null ? "" : String(data.active).trim().toLowerCase();
      let active = true;
      let error = "";
      if (activeText && ["1", "true", "yes", "y", "active", "on"].includes(activeText)) active = true;
      else if (activeText && ["0", "false", "no", "n", "inactive", "off"].includes(activeText)) active = false;
      else if (activeText) error = "active must be true or false";
      if (!error && !committee) error = "committee is required";
      else if (!error && !group) error = "group is required";
      else if (!error && !name) error = "name is required";
      else if (!error && committee.length > 120) error = "committee must be 120 characters or fewer";
      else if (!error && group.length > 120) error = "group must be 120 characters or fewer";
      else if (!error && name.length > 200) error = "name must be 200 characters or fewer";
      else if (!error && (!Number.isInteger(slots) || slots < 1)) error = "slots must be a whole number of at least 1";
      else if (!error && slots > 1000) error = "slots must be 1000 or fewer";
      return { row, committee, group, name, slots, active, error };
    });
    setBulkPreview({ rows, errors });
  };

  const confirmBulk = async () => {
    if (!bulkPreview) return;
    const valid = bulkPreview.rows.filter((row) => !row.error);
    if (!valid.length) {
      setPfError("There are no valid rows to import.");
      return;
    }
    setBulkBusy(true);
    setPfError("");
    setPfNotice("");
    setBulkResult(null);
    try {
      const payload = valid.map(({ committee, group, name, slots, active }) => ({
        committee, group, name, slots, active,
      }));
      const { data } = await axios.post(`${API}/admin/portfolios/bulk`, payload, {
        headers: { "x-admin-key": key, "Content-Type": "application/json" },
        params: { mode: bulkMode },
      });
      setBulkResult(data);
      setBulkPreview(null);
      flash(`Import complete: ${data.added} added, ${data.updated} updated, ${data.skipped} skipped.`);
      loadPortfolios();
    } catch (err) {
      fail(err, "Could not import portfolios");
    } finally {
      setBulkBusy(false);
    }
  };

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#F4F9F9] flex items-center justify-center px-6">
        <form
          data-testid="admin-login-form"
          onSubmit={(e) => {
            e.preventDefault();
            load(key);
          }}
          className="w-full max-w-sm rounded-lg bg-white border border-[#E5E5E5] p-10 shadow-[0_4px_20px_rgba(29,155,216,0.08)] text-center"
        >
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-[#5E9E22]/10 text-[#5E9E22]">
            <Lock className="h-5 w-5" />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#0B3D66]">Admin Access</h1>
          <p className="mt-2 text-sm text-[#4A4E69]">Enter the admin key to view all responses.</p>
          <Input
            data-testid="admin-key-input"
            type="password"
            placeholder="Admin key"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className="mt-6 bg-white border-[#E5E5E5] text-[#0B3D66] h-12"
          />
          {error && (
            <p data-testid="admin-key-error" className="mt-3 text-sm text-red-500">{error}</p>
          )}
          <button
            type="submit"
            data-testid="admin-login-btn"
            disabled={loading || !key}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-6 py-3 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "View Responses"}
          </button>
        </form>
      </div>
    );
  }

  const portfolioGroups = portfolios.reduce((acc, item) => {
    (acc[item.committee] = acc[item.committee] || []).push(item);
    return acc;
  }, Object.create(null));
  const previewRowErrors = bulkPreview ? bulkPreview.rows.filter((row) => row.error).length : 0;
  const previewErrors = (bulkPreview?.errors?.length || 0) + previewRowErrors;
  const previewValid = bulkPreview ? bulkPreview.rows.filter((row) => !row.error).length : 0;
  const canImport = Boolean(bulkPreview) && previewErrors === 0 && previewValid > 0 && !bulkBusy;

  const delegateGroups = (() => {
    const search = regSearch.toLowerCase().trim();
    const matches = (r) => {
      if (regPaymentFilter !== "all" && r.payment_status !== regPaymentFilter) return false;
      if (!search) return true;
      return [r.full_name, r.email, r.phone, r.institution]
        .some((value) => (value || "").toLowerCase().includes(search));
    };
    return [
      {
        key: "kva",
        title: "KVA Student Registrations",
        file: "kvamun-kva-students.csv",
        testid: "kva",
        rows: (delegates || []).filter((r) => r.is_kva && matches(r)),
      },
      {
        key: "external",
        title: "External Delegate Registrations",
        file: "kvamun-external-delegates.csv",
        testid: "external",
        rows: (delegates || []).filter((r) => !r.is_kva && matches(r)),
      },
    ];
  })();

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F4F9F9] py-14 px-6">
      <div className="max-w-7xl mx-auto" data-testid="admin-dashboard">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-bold text-[#0B3D66]">KVAMUN 2027 — Admin</h1>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="admin-export-excel"
              onClick={() => downloadAdminExport("xlsx")}
              disabled={exporting === "xlsx"}
              className="inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4E861C] disabled:opacity-60"
            >
              {exporting === "xlsx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download Excel
            </button>
            <button
              data-testid="admin-refresh-btn"
              onClick={() => { load(key); loadPortfolios(key); }}
              className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B3D66] hover:border-[#5E9E22] transition-colors"
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>
        </div>

        {(pfError || pfNotice) && (
          <div aria-live="polite" className="mt-4 space-y-2">
            {pfError && (
              <p data-testid="portfolio-error" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{pfError}</p>
            )}
            {pfNotice && (
              <p key={pfNoticeKey} data-testid="portfolio-notice" className="kv-admin-notice rounded-lg border border-[#5E9E22]/30 bg-[#5E9E22]/10 px-4 py-3 text-sm text-[#3F7014]">{pfNotice}</p>
            )}
          </div>
        )}

        <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v); if (v === "allotment") { loadAllotmentQueue(); loadEmailLog(); } }} className="mt-8 w-full">
          <TabsList className="h-auto flex-wrap justify-start gap-1 rounded-lg border border-[#E5E5E5] bg-white p-1">
            <TabsTrigger
              value="responses"
              data-testid="admin-tab-responses"
              className="rounded-md px-5 py-2 text-sm font-semibold text-[#0B3D66] data-[state=active]:bg-[#5E9E22] data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              Registrations
            </TabsTrigger>
            <TabsTrigger
              value="portfolios"
              data-testid="admin-tab-portfolios"
              className="rounded-md px-5 py-2 text-sm font-semibold text-[#0B3D66] data-[state=active]:bg-[#5E9E22] data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              Portfolios
            </TabsTrigger>
            <TabsTrigger
              value="payments"
              data-testid="admin-tab-payments"
              className="rounded-md px-5 py-2 text-sm font-semibold text-[#0B3D66] data-[state=active]:bg-[#5E9E22] data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              Payments
            </TabsTrigger>
            <TabsTrigger
              value="allotment"
              data-testid="admin-tab-allotment"
              className="rounded-md px-5 py-2 text-sm font-semibold text-[#0B3D66] data-[state=active]:bg-[#5E9E22] data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              Allotment
            </TabsTrigger>
            <TabsTrigger
              value="fee-phase"
              data-testid="admin-tab-fee-phase"
              className="rounded-md px-5 py-2 text-sm font-semibold text-[#0B3D66] data-[state=active]:bg-[#5E9E22] data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              Phase &amp; fees
            </TabsTrigger>
            <TabsTrigger
              value="discounts"
              data-testid="admin-tab-discounts"
              className="rounded-md px-5 py-2 text-sm font-semibold text-[#0B3D66] data-[state=active]:bg-[#5E9E22] data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              Discount codes
            </TabsTrigger>
          </TabsList>

          <TabsContent value="fee-phase">
            <FeePhaseSettings adminKey={key} />
          </TabsContent>

          <TabsContent value="discounts">
            <DiscountCodes adminKey={key} />
          </TabsContent>

          <TabsContent value="responses">
            <section className="mt-8">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-full max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4A4E69]" />
                  <Input
                    placeholder="Search by name, email, phone, or school…"
                    value={regSearch}
                    onChange={(e) => {
                      setRegSearch(e.target.value);
                      setSelectedRegs(new Set());
                    }}
                    className="h-11 w-full bg-white border-[#E5E5E5] text-[#0B3D66] pl-10 pr-4"
                  />
                </div>
                <Select
                  value={regPaymentFilter}
                  onValueChange={(value) => {
                    setRegPaymentFilter(value);
                    setSelectedRegs(new Set());
                  }}
                >
                  <SelectTrigger className="h-11 w-full bg-white border-[#E5E5E5] text-[#0B3D66] sm:w-[190px]">
                    <SelectValue placeholder="Payment status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All payments</SelectItem>
                    <SelectItem value="unpaid">Unpaid</SelectItem>
                    <SelectItem value="pending_verification">Pending verification</SelectItem>
                    <SelectItem value="verified">Verified</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
                {selectedRegs.size > 0 && (
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={deleteSelectedRegs}
                      data-testid="admin-delete-selected"
                      className="inline-flex items-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
                    >
                      <Trash2 className="h-4 w-4" /> Delete selected ({selectedRegs.size})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedRegs(new Set())}
                      className="text-sm font-medium text-[#4A4E69] hover:text-[#0B3D66]"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {delegateGroups.map((group) => {
                const allSelected = group.rows.length > 0 && group.rows.every((r) => selectedRegs.has(r.id));
                const someSelected = group.rows.some((r) => selectedRegs.has(r.id));
                return (
                  <div key={group.key} className="mt-8" data-testid={`delegates-${group.testid}-section`}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#0B3D66]">
                        <Users className="h-5 w-5 text-[#1D9BD8]" /> {group.title}
                        <span data-testid={`delegate-count-${group.testid}`} className="text-sm font-body font-medium text-[#4A4E69]">
                          ({group.rows.length})
                        </span>
                      </h2>
                      <button
                        data-testid={`export-delegates-${group.testid}-btn`}
                        onClick={() =>
                          downloadCsv(
                            group.file,
                            ["Timestamp","Name","Email","Phone","Guardian","Guardian Phone","School","Referred By","Committee 1","Portfolio 1","Portfolio 2","Committee 2","Portfolio Backup","Code","Fee Due","Payment Status","UTR","Rejection Reason","Allotted Committee","Allotted Portfolio","Fully Registered","Terms Accepted","Phase"],
                            group.rows.map((r) => [r.created_at, r.full_name, r.email, r.phone, r.guardian_name, r.guardian_phone, r.institution, r.referred_by, r.committee_preference, r.portfolio_preference, r.portfolio_preference_alt, r.committee_preference_2, r.portfolio_preference_2, r.discount_code, r.fee_due, r.payment_status, r.utr, r.reject_reason, r.allotted_committee, r.allotted_portfolio, r.fully_registered, r.agreed_to_terms ? "Yes" : "No", r.fee_phase || ""])
                          )
                        }
                        className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-4 py-2 text-xs font-semibold text-[#0B3D66] transition-colors hover:border-[#1D9BD8]"
                      >
                        <Download className="h-3.5 w-3.5" /> Download CSV
                      </button>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-[#E5E5E5] bg-white shadow-sm">
                      <div className="max-h-[70vh] overflow-auto">
                        <table className="w-full min-w-[900px]" data-testid={`delegates-table-${group.testid}`}>
                          <thead className="sticky top-0 z-10 border-b border-[#E5E5E5] bg-[#F4F9F9]">
                            <tr>
                              <th className={`${regTh} w-10`}>
                                <input
                                  type="checkbox"
                                  checked={allSelected}
                                  ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected; }}
                                  onChange={(e) => toggleGroupSelection(group.rows, e.target.checked)}
                                  aria-label={`Select all ${group.title}`}
                                  className="h-4 w-4 rounded border-[#C9D2DA] text-[#5E9E22] focus:ring-[#5E9E22]"
                                />
                              </th>
                              <th className={regTh}>Delegate</th>
                              <th className={regTh}>Preferences</th>
                              <th className={regTh}>Payment</th>
                              <th className={regTh}>Registered</th>
                              <th className={`${regTh} text-right`}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.rows.length === 0 && (
                              <tr>
                                <td colSpan={6} className="px-4 py-10 text-center text-sm text-[#4A4E69]">
                                  No registrations match your filters.
                                </td>
                              </tr>
                            )}
                            {group.rows.map((r) => {
                              const selected = selectedRegs.has(r.id);
                              const statusClass = PAYMENT_STATUS_COLORS[r.payment_status] || PAYMENT_STATUS_COLORS.unpaid;
                              const fee = r.fee_due ?? r.amount_due;
                              return (
                                <tr key={r.id} className={`border-b border-[#E5E5E5]/60 align-top last:border-0 ${selected ? "bg-[#5E9E22]/5" : "hover:bg-[#F4F9F9]/60"}`}>
                                  <td className="px-3 py-3">
                                    <input
                                      type="checkbox"
                                      checked={selected}
                                      onChange={() => toggleRegSelection(r.id)}
                                      aria-label={`Select ${r.full_name}`}
                                      className="h-4 w-4 rounded border-[#C9D2DA] text-[#5E9E22] focus:ring-[#5E9E22]"
                                    />
                                  </td>
                                  <td className={regTd}>
                                    <div className="font-semibold text-[#0B3D66]">{r.full_name}</div>
                                    <div className="text-xs text-[#4A4E69]">{r.email}</div>
                                    <div className="text-xs text-[#4A4E69]">
                                      {r.phone}
                                      {r.institution ? ` · ${r.institution}` : ""}
                                    </div>
                                    {(r.guardian_name || r.guardian_phone) && (
                                      <div className="mt-1 text-[11px] text-[#4A4E69]">
                                        Guardian: {r.guardian_name}{r.guardian_phone ? ` · ${r.guardian_phone}` : ""}
                                      </div>
                                    )}
                                  </td>
                                  <td className={regTd}>
                                    <div className="min-w-[200px] space-y-2.5">
                                      <div>
                                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E9E22]">
                                          First preference
                                        </div>
                                        <div className="mt-0.5 font-semibold text-[#0B3D66]">{r.committee_preference}</div>
                                        {[r.portfolio_preference, r.portfolio_preference_alt].some(Boolean) && (
                                          <div className="mt-0.5 text-xs text-[#4A4E69]">
                                            Portfolios: {[r.portfolio_preference, r.portfolio_preference_alt].filter(Boolean).join(" / ")}
                                          </div>
                                        )}
                                      </div>
                                      {(r.committee_preference_2 || r.portfolio_preference_2) && (
                                        <div>
                                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E9E22]">
                                            Second preference
                                          </div>
                                          {r.committee_preference_2 && (
                                            <div className="mt-0.5 font-semibold text-[#0B3D66]">{r.committee_preference_2}</div>
                                          )}
                                          {r.portfolio_preference_2 && (
                                            <div className="mt-0.5 text-xs text-[#4A4E69]">
                                              Portfolio: {r.portfolio_preference_2}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      {r.allotted_portfolio && (
                                        <div className="border-t border-[#E5E5E5] pt-2 text-[11px] font-medium text-[#3F7014]">
                                          Allotted: {r.allotted_portfolio}{r.allotted_committee ? ` · ${r.allotted_committee}` : ""}
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className={regTd}>
                                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass}`}>
                                      {PAYMENT_STATUS_LABELS[r.payment_status] || r.payment_status || "Unpaid"}
                                    </span>
                                    <div className="mt-1 text-xs font-semibold text-[#0B3D66]">
                                      {fee != null ? `₹${fee}` : "—"}
                                    </div>
                                    {r.fee_phase && (
                                      <div className="text-[11px] text-[#4A4E69]">{r.fee_phase}</div>
                                    )}
                                    {r.utr && <div className="text-[11px] font-mono text-[#4A4E69]">UTR: {r.utr}</div>}
                                    {r.reject_reason && (
                                      <div className="mt-1 max-w-[220px] break-words text-[11px] text-red-600">{r.reject_reason}</div>
                                    )}
                                  </td>
                                  <td className={`${regTd} text-xs text-[#4A4E69]`}>
                                    <div>{fmt(r.created_at)}</div>
                                    {r.referred_by && <div className="mt-1">Referred by: {r.referred_by}</div>}
                                    {r.discount_code && <div className="mt-1">Code: {r.discount_code}</div>}
                                    {r.waitlist && (
                                      <div className="mt-1 inline-flex rounded-full border border-[#B45309]/30 bg-[#B45309]/10 px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                                        Waitlisted
                                      </div>
                                    )}
                                  </td>
                                  <td className={`${regTd} text-right`}>
                                    <button
                                      type="button"
                                      onClick={() => deleteRegistration(r.id, r.full_name)}
                                      data-testid={`admin-delete-reg-${r.id}`}
                                      className="inline-flex items-center gap-1 rounded-full border border-red-100 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-100 hover:text-red-700"
                                    >
                                      <Trash2 className="h-3 w-3" /> Delete
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>

        <section className="mt-12">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#0B3D66]">
            <Megaphone className="h-5 w-5 text-[#5E9E22]" /> Campus Ambassador Applications
            <span data-testid="ca-count" className="text-sm font-body font-medium text-[#4A4E69]">
              ({ambassadors?.length ?? 0})
            </span>
          </h2>
          <button
            data-testid="export-ambassadors-btn"
            onClick={() =>
              downloadCsv(
                "kvmun-campus-ambassadors.csv",
                ["Timestamp","Name","Grade","School","Contact","Email","Experience","Why Join"],
                (ambassadors || []).map((c) => [c.created_at, c.full_name, c.grade, c.school, c.phone, c.email, c.experience, c.why_join])
              )
            }
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C]"
          >
            <Download className="h-4 w-4" /> Download Spreadsheet (CSV)
          </button>
          <div className="mt-4 overflow-hidden rounded-xl border border-[#E5E5E5] bg-white shadow-sm">
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full min-w-[1000px]" data-testid="ambassadors-table">
                <thead className="sticky top-0 z-10 border-b border-[#E5E5E5] bg-[#F4F9F9]">
                  <tr>
                    <th className={regTh}>Applicant</th>
                    <th className={regTh}>Experience</th>
                    <th className={regTh}>Why Join</th>
                    <th className={regTh}>Applied</th>
                    <th className={`${regTh} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {ambassadors?.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-[#4A4E69]">
                        No applications yet.
                      </td>
                    </tr>
                  )}
                  {ambassadors?.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-[#E5E5E5]/60 align-top last:border-0 hover:bg-[#F4F9F9]/60"
                    >
                      <td className={regTd}>
                        <div className="font-semibold text-[#0B3D66]">{c.full_name}</div>
                        <div className="text-xs text-[#4A4E69]">{c.email}</div>
                        <div className="text-xs text-[#4A4E69]">
                          {[c.phone, c.grade].filter(Boolean).join(" · ")}
                        </div>
                        {c.school && (
                          <div className="mt-1 max-w-[240px] whitespace-normal break-words text-[11px] text-[#4A4E69]">
                            School: {c.school}
                          </div>
                        )}
                      </td>
                      <td className={regTd}>
                        <div className="min-w-[260px] max-w-[440px] whitespace-pre-wrap break-words text-sm leading-relaxed text-[#4A4E69]">
                          {c.experience || "—"}
                        </div>
                      </td>
                      <td className={regTd}>
                        <div className="min-w-[260px] max-w-[440px] whitespace-pre-wrap break-words text-sm leading-relaxed text-[#4A4E69]">
                          {c.why_join || "—"}
                        </div>
                      </td>
                      <td className={`${regTd} text-xs text-[#4A4E69]`}>
                        <div>{fmt(c.created_at)}</div>
                      </td>
                      <td className={`${regTd} text-right`}>
                        <button
                          type="button"
                          onClick={() => deleteCampusAmbassador(c.id, c.full_name)}
                          data-testid={`admin-delete-ca-${c.id}`}
                          className="inline-flex items-center gap-1 rounded-full border border-red-100 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-100 hover:text-red-700"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
          </TabsContent>

          <TabsContent value="portfolios">
            <div className="mt-8" data-testid="admin-portfolios">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0B3D66]">Portfolios</h2>
                  <p className="mt-1 max-w-2xl text-sm text-[#4A4E69]">
                    Manage what delegates can pick. Inactive portfolios disappear from the public matrix.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={downloadTemplate}
                    data-testid="portfolio-template-btn"
                    className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B3D66] transition-colors hover:border-[#5E9E22]"
                  >
                    <FileDown className="h-4 w-4" /> Download template
                  </button>
                  <button
                    type="button"
                    onClick={() => loadPortfolios()}
                    data-testid="portfolio-refresh-btn"
                    className="inline-flex items-center gap-2 rounded-full bg-[#1D9BD8] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#1283BC]"
                  >
                    <RefreshCw className="h-4 w-4" /> Refresh
                  </button>
                </div>
              </div>

              <div aria-live="polite" className="mt-4">
                {pfError && (
                  <p data-testid="portfolio-error" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{pfError}</p>
                )}
                {pfNotice && (
                  <p key={pfNoticeKey} data-testid="portfolio-notice" className="kv-admin-notice rounded-lg border border-[#5E9E22]/30 bg-[#5E9E22]/10 px-4 py-3 text-sm text-[#3F7014]">{pfNotice}</p>
                )}
              </div>

              <form
                onSubmit={addPortfolio}
                className="mt-6 grid grid-cols-1 gap-3 rounded-lg border border-[#E5E5E5] bg-white p-5 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
              >
                <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                  Committee
                  <Input
                    data-testid="portfolio-new-committee"
                    list="portfolio-committees"
                    value={newPf.committee}
                    onChange={(e) => setNewPf((current) => ({ ...current, committee: e.target.value }))}
                    placeholder="UN Trade And Development"
                    required
                    maxLength={120}
                    className="mt-1 h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                  Group
                  <Input
                    data-testid="portfolio-new-group"
                    value={newPf.group}
                    onChange={(e) => setNewPf((current) => ({ ...current, group: e.target.value }))}
                    placeholder="Countries"
                    required
                    maxLength={120}
                    className="mt-1 h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                  Name
                  <Input
                    data-testid="portfolio-new-name"
                    value={newPf.name}
                    onChange={(e) => setNewPf((current) => ({ ...current, name: e.target.value }))}
                    placeholder="Brazil"
                    required
                    maxLength={200}
                    className="mt-1 h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                  Slots
                  <Input
                    data-testid="portfolio-new-slots"
                    type="number"
                    min="1"
                    max="1000"
                    value={newPf.slots}
                    onChange={(e) => setNewPf((current) => ({ ...current, slots: e.target.value }))}
                    required
                    className="mt-1 h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                  />
                </label>
                <button
                  type="submit"
                  data-testid="portfolio-add-btn"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-6 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] lg:col-span-2"
                >
                  <Plus className="h-4 w-4" /> Add portfolio
                </button>
              </form>
              <datalist id="portfolio-committees">
                {Object.keys(portfolioGroups).map((name) => <option key={name} value={name} />)}
              </datalist>

              <section className="mt-8 rounded-lg border border-[#E5E5E5] bg-white p-5 sm:p-6" data-testid="interactive-builder">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#0B3D66]">Interactive Committee Builder</h3>
                    <p className="mt-1 text-sm text-[#4A4E69]">Create a committee and add portfolios one by one — no CSV needed.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBuilderOpen(true)}
                    className="inline-flex items-center gap-2 rounded-full bg-[#1D9BD8] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#1283BC]"
                  >
                    <Plus className="h-4 w-4" /> Open Builder
                  </button>
                </div>
              </section>

              {pfLoading && portfolios.length === 0 ? (
                <div className="mt-8 flex items-center gap-2 text-sm text-[#4A4E69]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading portfolios…
                </div>
              ) : Object.keys(portfolioGroups).length === 0 ? (
                <p className="mt-8 rounded-lg border border-[#E5E5E5] bg-white px-4 py-6 text-sm text-[#4A4E69]">
                  No portfolios yet. Add one above or import a CSV.
                </p>
              ) : (
                <div className="mt-8 space-y-8">
                  {Object.entries(portfolioGroups).map(([committee, items]) => (
                    <section
                      key={committee}
                      data-testid={`portfolio-group-${committee.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                    >
                      <h3 className="font-display text-lg font-bold text-[#0B3D66]">
                        {committee}{" "}
                        <span className="font-body text-sm font-medium text-[#4A4E69]">({items.length})</span>
                      </h3>
                      <div className="mt-3 overflow-x-auto rounded-lg border border-[#E5E5E5] bg-white">
                        <table className="w-full">
                          <thead className="border-b border-[#E5E5E5] bg-[#F4F9F9]">
                            <tr>
                              <th className={th}>Name</th>
                              <th className={th}>Group</th>
                              <th className={th}>Slots</th>
                              <th className={th}>Active</th>
                              <th className={th}>Status</th>
                              <th className={`${th} text-right`}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((portfolio) => (editingId === portfolio.id ? (
                              <tr key={portfolio.id} className="border-b border-[#E5E5E5]/60 last:border-0">
                                <td className={td}>
                                  <Input
                                    value={editDraft.name}
                                    onChange={(e) => setEditDraft((draft) => ({ ...draft, name: e.target.value }))}
                                    aria-label={`Name for ${portfolio.name}`}
                                    data-testid={`portfolio-edit-name-${portfolio.id}`}
                                    maxLength={200}
                                    required
                                    className="h-9 min-w-[12rem] bg-white border-[#E5E5E5] text-[#0B3D66]"
                                  />
                                </td>
                                <td className={td}>{portfolio.group}</td>
                                <td className={td}>
                                  <Input
                                    type="number"
                                    min="1"
                                    max="1000"
                                    value={editDraft.slots}
                                    onChange={(e) => setEditDraft((draft) => ({ ...draft, slots: e.target.value }))}
                                    aria-label={`Slots for ${portfolio.name}`}
                                    data-testid={`portfolio-edit-slots-${portfolio.id}`}
                                    className="h-9 w-20 bg-white border-[#E5E5E5] text-[#0B3D66]"
                                  />
                                </td>
                                <td className={td}>
                                  <Switch
                                    checked={editDraft.active}
                                    onCheckedChange={(checked) => setEditDraft((draft) => ({ ...draft, active: checked }))}
                                    aria-label={`Active status for ${portfolio.name}`}
                                  />
                                </td>
                                <td className={td}>
                                  <Select
                                    value={editDraft.status}
                                    onValueChange={(v) => setEditDraft((draft) => ({ ...draft, status: v }))}
                                    className="w-full"
                                  >
                                    <SelectTrigger className="h-9 bg-white border-[#E5E5E5] text-[#0B3D66]">
                                      <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent className="bg-white">
                                      {Object.entries(STATUS_COLORS).map(([key, color]) => (
                                        <SelectItem key={key} value={key} className={color}>
                                          {STATUS_LABELS[key]}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </td>
                                <td className={`${td} text-right`}>
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => saveEdit(portfolio)}
                                      data-testid={`portfolio-save-${portfolio.id}`}
                                      aria-label={`Save ${portfolio.name}`}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#5E9E22] hover:bg-[#5E9E22]/10 focus:outline-none focus:ring-2 focus:ring-[#5E9E22]"
                                    >
                                      <Save className="h-4 w-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      data-testid={`portfolio-cancel-${portfolio.id}`}
                                      aria-label={`Cancel editing ${portfolio.name}`}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#4A4E69] hover:bg-[#E5E5E5]/60 focus:outline-none focus:ring-2 focus:ring-[#5E9E22]"
                                    >
                                      <X className="h-4 w-4" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              <tr key={portfolio.id} className="border-b border-[#E5E5E5]/60 last:border-0">
                                <td className={`${td} font-medium`}>
                                  {portfolio.name}
                                  {!portfolio.active && (
                                    <span className="ml-2 align-middle text-[10px] uppercase tracking-widest text-[#4A4E69]">hidden</span>
                                  )}
                                </td>
                                <td className={td}>{portfolio.group}</td>
                                <td className={td}>{portfolio.slots}</td>
                                <td className={td}>
                                  <Switch
                                    checked={portfolio.active}
                                    onCheckedChange={() => togglePortfolio(portfolio)}
                                    aria-label={`${portfolio.active ? "Hide" : "Show"} ${portfolio.name} in the public matrix`}
                                    data-testid={`portfolio-active-${portfolio.id}`}
                                  />
                                </td>
                                <td className={td}>
                                  <Select
                                    value={portfolio.status}
                                    onValueChange={(v) => updatePortfolioStatus(portfolio, v)}
                                    className="w-full"
                                  >
                                    <SelectTrigger className="h-9 bg-white border-[#E5E5E5] text-[#0B3D66]">
                                      <SelectValue placeholder={STATUS_LABELS[portfolio.status]} />
                                    </SelectTrigger>
                                    <SelectContent className="bg-white">
                                      {Object.entries(STATUS_COLORS).map(([key, color]) => (
                                        <SelectItem key={key} value={key} className={color}>
                                          {STATUS_LABELS[key]}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </td>
                                <td className={`${td} text-right`}>
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEdit(portfolio)}
                                      data-testid={`portfolio-edit-${portfolio.id}`}
                                      aria-label={`Edit ${portfolio.name}`}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#1D9BD8] hover:bg-[#1D9BD8]/10 focus:outline-none focus:ring-2 focus:ring-[#5E9E22]"
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deletePortfolio(portfolio)}
                                      data-testid={`portfolio-delete-${portfolio.id}`}
                                      aria-label={`Delete ${portfolio.name}`}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-red-500 hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-[#5E9E22]"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ))}
                </div>
              )}

              <section className="mt-10 rounded-lg border border-[#E5E5E5] bg-white p-5 sm:p-6" data-testid="portfolio-bulk">
                <h3 className="font-display text-lg font-bold text-[#0B3D66]">Bulk import</h3>
                <p className="mt-1 text-sm text-[#4A4E69]">
                  Paste CSV/JSON or upload a .csv file. Columns: committee, group, name, slots (active is optional).
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="portfolio-bulk-file" className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                      Upload .csv
                    </label>
                    <input
                      id="portfolio-bulk-file"
                      type="file"
                      accept=".csv,text/csv"
                      onChange={onCsvFile}
                      data-testid="portfolio-bulk-file"
                      className="mt-1 block w-full text-sm text-[#4A4E69] file:mr-3 file:rounded-full file:border-0 file:bg-[#1D9BD8] file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-[#1283BC] focus:outline-none focus:ring-2 focus:ring-[#5E9E22]"
                    />
                    {bulkFileName && <p className="mt-1 text-xs text-[#4A4E69]">Loaded: {bulkFileName}</p>}
                  </div>
                  <div>
                    <label htmlFor="portfolio-bulk-mode" className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                      Mode
                    </label>
                    <select
                      id="portfolio-bulk-mode"
                      value={bulkMode}
                      onChange={(e) => setBulkMode(e.target.value)}
                      data-testid="portfolio-bulk-mode"
                      className="mt-1 h-11 w-full rounded-md border border-[#E5E5E5] bg-white px-3 text-sm text-[#0B3D66] focus:outline-none focus:ring-2 focus:ring-[#5E9E22]"
                    >
                      <option value="append">Append or update matching portfolios</option>
                      <option value="replace_committee">Replace portfolios for committees in the file</option>
                    </select>
                  </div>
                </div>

                <label htmlFor="portfolio-bulk-text" className="mt-4 block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                  CSV or JSON
                </label>
                <Textarea
                  id="portfolio-bulk-text"
                  value={bulkText}
                  onChange={(e) => {
                    setBulkText(e.target.value);
                    setBulkPreview(null);
                    setBulkResult(null);
                    setPfError("");
                  }}
                  rows={8}
                  spellCheck={false}
                  data-testid="portfolio-bulk-text"
                  placeholder={"committee,group,name,slots\nUN Trade And Development,Countries,Brazil,1"}
                  className="mt-1 font-mono text-xs bg-white border-[#E5E5E5] text-[#0B3D66]"
                />

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={buildBulkPreview}
                    data-testid="portfolio-bulk-preview"
                    className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B3D66] transition-colors hover:border-[#5E9E22]"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={confirmBulk}
                    disabled={!canImport}
                    data-testid="portfolio-bulk-confirm"
                    className="inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Confirm import
                  </button>
                  {bulkPreview && (
                    <span className="text-sm text-[#4A4E69]">
                      {previewValid} valid · {previewErrors} {previewErrors === 1 ? "error" : "errors"}
                    </span>
                  )}
                </div>

                {bulkPreview?.errors?.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm text-red-600" data-testid="portfolio-bulk-errors">
                    {bulkPreview.errors.map((err, index) => (
                      <li key={`${err.row}-${index}`}>Row {err.row}: {err.error}</li>
                    ))}
                  </ul>
                )}

                {bulkPreview?.rows?.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-[#E5E5E5]">
                    <table className="w-full" data-testid="portfolio-bulk-preview-table">
                      <thead className="border-b border-[#E5E5E5] bg-[#F4F9F9]">
                        <tr>
                          <th className={th}>Row</th><th className={th}>Committee</th><th className={th}>Group</th>
                          <th className={th}>Name</th><th className={th}>Slots</th><th className={th}>Active</th>
                          <th className={th}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkPreview.rows.slice(0, 200).map((row, index) => (
                          <tr key={`${row.row}-${index}`} className="border-b border-[#E5E5E5]/60 last:border-0">
                            <td className={td}>{row.row}</td>
                            <td className={td}>{row.committee || "—"}</td>
                            <td className={td}>{row.group || "—"}</td>
                            <td className={td}>{row.name || "—"}</td>
                            <td className={td}>{row.slots}</td>
                            <td className={td}>{row.active ? "Yes" : "No"}</td>
                            <td className={`${td} ${row.error ? "text-red-600" : "text-[#5E9E22]"}`}>{row.error || "Ready"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {bulkPreview.rows.length > 200 && (
                      <p className="px-4 py-2 text-xs text-[#4A4E69]">Showing the first 200 of {bulkPreview.rows.length} rows.</p>
                    )}
                  </div>
                )}

                {bulkResult && (
                  <div className="mt-4 rounded-lg border border-[#E5E5E5] bg-[#F4F9F9] px-4 py-3 text-sm text-[#0B3D66]" data-testid="portfolio-bulk-result">
                    <p className="font-semibold">Import result</p>
                    <p className="mt-1">{bulkResult.added} added · {bulkResult.updated} updated · {bulkResult.skipped} skipped</p>
                    {bulkResult.errors?.length > 0 && (
                      <ul className="mt-2 space-y-1 text-red-600">
                        {bulkResult.errors.map((err, index) => (
                          <li key={`${err.row}-${index}`}>Row {err.row}: {err.error}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            </div>
          </TabsContent>

          <TabsContent value="payments">
            <div className="mt-8" data-testid="admin-payments">
              {/* Stats Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
                <div className="kv-fade-up kv-stagger-1 rounded-lg bg-white p-6 border border-[#E5E5E5]">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">Total</p>
                  <p className="text-2xl font-bold text-[#0B3D66]">{paymentsStats.total}</p>
                </div>
                <div className="kv-fade-up kv-stagger-2 rounded-lg bg-white p-6 border border-[#E5E5E5]">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">Pending</p>
                  <p className="text-2xl font-bold text-[#B45309]">{paymentsStats.pending}</p>
                </div>
                <div className="kv-fade-up kv-stagger-3 rounded-lg bg-white p-6 border border-[#E5E5E5]">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">Verified</p>
                  <p className="text-2xl font-bold text-[#5E9E22]">{paymentsStats.verified}</p>
                </div>
              </div>

              {/* Filter */}
              <div className="flex gap-2 mb-6">
                {["all", "unpaid", "pending_verification", "verified", "rejected"].map((status) => (
                  <button
                    key={status}
                    onClick={() => {
                      setPaymentsFilter(status);
                      loadPayments(key, status === "all" ? undefined : status);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      paymentsFilter === status
                        ? "bg-[#1D9BD8] text-white"
                        : "bg-[#F4F9F9] text-[#4A4E69] border border-[#E5E5E5] hover:bg-[#E5E5E5]"
                    }`}
                  >
                    {status.charAt(0).toUpperCase() + status.slice(1).replace("_", " ")}
                  </button>
                ))}
              </div>

              {/* Exports */}
              <div className="mb-6">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => downloadAdminExport("xlsx")}
                    disabled={exporting === "xlsx"}
                    data-testid="admin-export-payments-xlsx"
                    className="inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#4E861C] disabled:opacity-60"
                  >
                    {exporting === "xlsx" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    Download Excel Workbook
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadAdminExport("csv")}
                    disabled={exporting === "csv"}
                    data-testid="admin-export-payments-csv"
                    className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B3D66] transition-colors hover:border-[#5E9E22] disabled:opacity-60"
                  >
                    {exporting === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    Export Registrations CSV
                  </button>
                </div>
                <p className="mt-2 text-xs text-[#4A4E69]">
                  Excel includes Summary, Registrations, Allotments &amp; Attendance (with blank Present / Remarks
                  columns for check-in) and Campus Ambassadors sheets.
                </p>
                <p className="mt-2 text-xs text-[#4A4E69]">
                  Unpaid delegates can still pay from the Status page. Use <strong>Add UTR</strong> when a delegate
                  pays later — it records the 12-digit UTR and marks their payment verified.
                </p>
              </div>

              {/* Payments Table */}
              <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] bg-white">
                <table className="w-full text-sm">
                  <thead className="border-b border-[#E5E5E5] bg-[#F4F9F9]">
                    <tr>
                      <th className={th}>Name</th>
                      <th className={th}>Email</th>
                      <th className={th}>Committee</th>
                      <th className={th}>Amount Due</th>
                      <th className={th}>Status</th>
                      <th className={th}>UTR</th>
                      <th className={th}>Submitted</th>
                      <th className={`${th} text-right`}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.length === 0 && (
                      <tr><td className={`${td} text-[#4A4E69]`} colSpan={8}>No payments found.</td></tr>
                    )}
                    {payments.map((r) => {
                      const statusColor = PAYMENT_STATUS_COLORS[r.payment_status] || PAYMENT_STATUS_COLORS.unpaid;
                      return (
                        <tr key={r.id} className="border-b border-[#E5E5E5]/60 last:border-0">
                          <td className={td}>{r.full_name}</td>
                          <td className={td}>{r.email}</td>
                          <td className={td}>{r.committee_preference}</td>
                          <td className={td}>&#8377;{r.amount_due || r.fee_due}</td>
                          <td className={td}>
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColor}`}>
                              {r.payment_status.replace("_", " ").toUpperCase()}
                            </span>
                          </td>
                          <td className={td}>
                            {editingUtrId === r.id ? (
                              <Input
                                autoFocus
                                value={utrDraft}
                                onChange={(e) => setUtrDraft(e.target.value.replace(/\D/g, "").slice(0, 12))}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    saveManualUtr(r.id);
                                  } else if (e.key === "Escape") {
                                    setEditingUtrId(null);
                                    setUtrDraft("");
                                  }
                                }}
                                inputMode="numeric"
                                maxLength={12}
                                placeholder="12-digit UTR"
                                aria-label={`UTR for ${r.full_name}`}
                                data-testid={`admin-utr-input-${r.id}`}
                                className="h-8 w-36 bg-white border-[#E5E5E5] font-mono text-xs text-[#0B3D66]"
                              />
                            ) : (
                              r.utr || "—"
                            )}
                          </td>
                          <td className={td}>{r.payment_submitted_at ? new Date(r.payment_submitted_at).toLocaleString("en-IN") : "—"}</td>
                          <td className={`${td} text-right`}>
                            {editingUtrId === r.id ? (
                              <>
                                <button
                                  onClick={() => saveManualUtr(r.id)}
                                  disabled={utrSaving || utrDraft.length !== 12}
                                  data-testid={`admin-save-utr-${r.id}`}
                                  className="mr-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#5E9E22]/10 text-[#3F7014] text-xs font-medium border border-[#5E9E22]/30 hover:bg-[#5E9E22]/20 transition-colors disabled:opacity-50"
                                >
                                  {utrSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Save UTR"}
                                </button>
                                <button
                                  onClick={() => {
                                    setEditingUtrId(null);
                                    setUtrDraft("");
                                  }}
                                  data-testid={`admin-cancel-utr-${r.id}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#F4F9F9] text-[#4A4E69] text-xs font-medium border border-[#E5E5E5] hover:bg-[#E5E5E5] transition-colors"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                {r.payment_status === "pending_verification" && (
                                  <>
                                    <button
                                      onClick={() => verifyPayment(r.id)}
                                      data-testid={`admin-verify-payment-${r.id}`}
                                      className="mr-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#5E9E22]/10 text-[#3F7014] text-xs font-medium border border-[#5E9E22]/30 hover:bg-[#5E9E22]/20 transition-colors"
                                    >
                                      Verify
                                    </button>
                                    <button
                                      onClick={() => {
                                        const reason = window.prompt(
                                          "Reject reason (optional):",
                                          "The UTR you submitted wasn't found. Please check and resubmit."
                                        );
                                        if (reason !== null) rejectPayment(r.id, reason);
                                      }}
                                      data-testid={`admin-reject-payment-${r.id}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-red-50 text-red-600 text-xs font-medium border border-red-100 hover:bg-red-100 hover:text-red-700 transition-colors"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                {(r.payment_status === "unpaid" || r.payment_status === "rejected") && (
                                  <button
                                    onClick={() => {
                                      setEditingUtrId(r.id);
                                      setUtrDraft("");
                                      setPfError("");
                                      setPfNotice("");
                                    }}
                                    data-testid={`admin-add-utr-${r.id}`}
                                    className="mr-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#1D9BD8]/10 text-[#0B6FA4] text-xs font-medium border border-[#1D9BD8]/30 hover:bg-[#1D9BD8]/20 transition-colors"
                                  >
                                    Add UTR
                                  </button>
                                )}
                                {r.payment_status === "rejected" && (
                                  <button
                                    onClick={() => {
                                      const reason = window.prompt(
                                        "Reject reason (optional):",
                                        "The UTR you submitted wasn't found. Please check and resubmit."
                                      );
                                      if (reason !== null) rejectPayment(r.id, reason);
                                    }}
                                    data-testid={`admin-rereject-payment-${r.id}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-red-50 text-red-600 text-xs font-medium border border-red-100 hover:bg-red-100 hover:text-red-700 transition-colors"
                                  >
                                    Reject Again
                                  </button>
                                )}
                              </>
                            )}
                            {r.payment_screenshot_url && (
                              <a
                                href={r.payment_screenshot_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#F4F9F9] text-[#1D9BD8] text-xs font-medium border border-[#E5E5E5] hover:bg-[#E5E5E5] transition-colors"
                                data-testid={`admin-view-screenshot-${r.id}`}
                              >
                                <Image className="h-3 w-3 mr-1" /> Screenshot
                              </a>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="allotment">
            <div className="mt-8" data-testid="admin-allotment">
              <div className="mb-6">
                <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#5E9E22]">
                  KVAMUN 2027
                </p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B3D66] sm:text-4xl">
                  Portfolio allotment
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-[#4A4E69] sm:text-base">
                  Select a verified delegate, quick-pick from their preferences, or allot any available
                  portfolio manually.
                </p>
              </div>

              {/* Stats strip */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4A4E69]">Verified</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#0B3D66]">
                    {allotmentStats?.payment_verified ?? "—"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4A4E69]">Allotted</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#5E9E22]">
                    {allotmentStats?.allotted ?? "—"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4A4E69]">Awaiting</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#B45309]">
                    {allotmentStats?.awaiting ?? "—"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4A4E69]">Waitlisted</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#DC2626]">
                    {allotmentStats?.waitlisted ?? "—"}
                  </p>
                </div>
              </div>

              {/* Filter card */}
              <section className="mt-6 rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)] sm:p-8">
                <h3 className="font-display text-2xl font-bold text-[#0B3D66]">Find a delegate</h3>
                <p className="mt-1 text-sm text-[#4A4E69]">
                  Filter verified registrations by status, committee, or search.
                </p>
                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[160px_220px_minmax(220px,1fr)_auto] xl:items-end">
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-[#0B3D66]">Status</label>
                    <Select value={allotmentFilter} onValueChange={setAllotmentFilter} className="w-full">
                      <SelectTrigger className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] focus:ring-[#5E9E22]">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent className="bg-white">
                        <SelectItem value="awaiting">Awaiting Allotment</SelectItem>
                        <SelectItem value="allotted">Allotted</SelectItem>
                        <SelectItem value="all">All Verified</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-[#0B3D66]">Committee</label>
                    <Select value={allotmentCommittee} onValueChange={setAllotmentCommittee} className="w-full">
                      <SelectTrigger className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] focus:ring-[#5E9E22]">
                        <SelectValue placeholder="All committees" />
                      </SelectTrigger>
                      <SelectContent className="bg-white">
                        <SelectItem value="all">All</SelectItem>
                        {allotmentCommittees.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-[#0B3D66]">Search</label>
                    <Input
                      placeholder="Name, email, ID, institution…"
                      value={allotmentSearch}
                      onChange={(e) => setAllotmentSearch(e.target.value)}
                      className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22] pl-9 pr-4"
                      leftIcon={<Search className="h-4 w-4 text-[#4A4E69]" />}
                    />
                  </div>
                  <button
                    onClick={loadAllotmentQueue}
                    disabled={allotmentLoading}
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-7 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] disabled:opacity-50"
                  >
                    {allotmentLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Filter className="h-4 w-4" />} Apply
                  </button>
                </div>
              </section>

              {allotmentError && (
                <p data-testid="allotment-error" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{allotmentError}</p>
              )}
              {allotmentNotice && (
                <p key={allotmentNoticeKey} data-testid="allotment-notice" className="kv-admin-notice mt-4 rounded-xl border border-[#5E9E22]/30 bg-[#5E9E22]/10 px-4 py-3 text-sm text-[#3F7014]">{allotmentNotice}</p>
              )}

              {/* Two columns */}
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* LEFT: delegate list */}
                <div className="flex flex-col rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)] lg:col-span-5">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-2xl font-bold text-[#0B3D66]">
                        Delegates{" "}
                        <span className="font-body text-sm font-medium text-[#4A4E69]">({allotmentQueue.length})</span>
                      </h3>
                      <p className="mt-1 text-sm text-[#4A4E69]">Verified registrations ready for allotment.</p>
                    </div>
                  </div>
                  <div className="max-h-[46rem] flex-1 min-h-0 space-y-2 overflow-y-auto pr-1">
                    {allotmentLoading ? (
                      <div className="py-6 text-center text-sm text-[#4A4E69]">
                        <Loader2 className="mr-1 inline h-4 w-4 animate-spin" /> Loading…
                      </div>
                    ) : allotmentQueue.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#A8D58A]/60 bg-[#EAF5E4] px-4 py-5 text-center text-sm text-[#0B3D66]">
                        No delegates match the filters.
                      </div>
                    ) : (
                      allotmentQueue.map((reg) => {
                        const isAllotted = reg.allotment_status === "allotted";
                        const badge = isAllotted
                          ? "bg-[#5E9E22]/10 text-[#3F7014] border-[#5E9E22]/30"
                          : reg.waitlist
                            ? "bg-[#DC2626]/10 text-[#991B1B] border-[#DC2626]/30"
                            : "bg-[#F4F9F9] text-[#4A4E69] border border-[#E5E5E5]";
                        const badgeText = isAllotted ? "Allotted" : reg.waitlist ? "Waitlisted" : "Verified";
                        const selected = selectedReg?.id === reg.id;
                        return (
                          <button
                            key={reg.id}
                            onClick={() => selectDelegate(reg)}
                            data-testid={`allotment-delegate-${reg.id}`}
                            className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                              selected
                                ? "border-[#5E9E22] bg-[#EAF5E4] shadow-[0_4px_14px_rgba(94,158,34,0.12)]"
                                : "border-[#E5E5E5] bg-white hover:border-[#A8D58A] hover:bg-[#F4F9F9]"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-semibold text-[#0B3D66]">{reg.full_name}</span>
                                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${badge}`}>{badgeText}</span>
                              </div>
                              <div className="mt-1 truncate text-xs text-[#4A4E69]">{reg.email}</div>
                              <div className="truncate text-xs text-[#4A4E69]">{reg.institution || "—"} · {reg.referred_by || "—"}</div>
                            </div>
                            <ChevronRight className={`h-4 w-4 shrink-0 ${selected ? "text-[#5E9E22]" : "text-[#4A4E69]/40"}`} />
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* RIGHT: selected delegate panel */}
                <div className="flex min-h-0 flex-col rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)] sm:p-8 lg:col-span-7">
                  {!selectedReg ? (
                    <div className="flex min-h-[24rem] flex-1 items-center justify-center rounded-xl border border-dashed border-[#A8D58A]/60 bg-[#EAF5E4] px-6 text-center text-sm text-[#0B3D66]">
                      Select a delegate from the left to view their preferences and allot a portfolio.
                    </div>
                  ) : (
                    <div className="min-h-0 flex-1 space-y-6">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#5E9E22]">
                          Selected delegate
                        </p>
                        <h3 className="mt-1 font-display text-3xl font-bold text-[#0B3D66]">{selectedReg.full_name}</h3>
                        <div className="mt-1 text-sm text-[#4A4E69]">{selectedReg.email}</div>
                        <div className="text-sm text-[#4A4E69] truncate">
                          {selectedReg.institution || "—"} · Referred by {selectedReg.referred_by || "—"}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            selectedReg.payment_status === "verified"
                              ? "bg-[#5E9E22]/10 text-[#3F7014] border-[#5E9E22]/30"
                              : "bg-[#B45309]/10 text-[#92400E] border-[#B45309]/30"
                          }`}>
                            {selectedReg.payment_status.replace("_", " ").toUpperCase()}
                          </span>
                          {selectedReg.agreed_to_terms && (
                            <span
                              data-testid="terms-accepted-badge"
                              title={selectedReg.terms_accepted_at || ""}
                              className="inline-flex items-center gap-1 rounded-full border border-[#1D9BD8]/30 bg-[#1D9BD8]/10 px-2.5 py-1 text-xs font-semibold text-[#0B3D66]"
                            >
                              Terms accepted
                            </span>
                          )}
                          {selectedReg.allotment_status === "allotted" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#5E9E22]/30 bg-[#5E9E22]/10 px-2.5 py-1 text-xs font-semibold text-[#3F7014]">
                              Allotted: {selectedReg.allotted_portfolio}
                            </span>
                          )}
                        </div>
                        <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#A8D58A]/50 bg-[#EAF5E4] px-4 py-3">
                          <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#5E9E22]" aria-hidden="true" />
                          <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5E9E22]">
                              Previous MUN experience
                            </div>
                            <div className="mt-1 whitespace-pre-line text-sm text-[#0B3D66]">
                              {selectedReg.previous_mun_experience || "NA"}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-[#E5E5E5] pt-5">
                        <h4 className="font-display text-2xl font-bold text-[#0B3D66]">Delegate preferences</h4>
                        <p className="mt-1 text-sm text-[#4A4E69]">
                          Quick-pick a preference below to allot it instantly.
                        </p>
                        <div className="mt-4 flex flex-wrap gap-3">
                          {[
                            { key: "1st", group: "First preference · Portfolio 1", committee: selectedReg.committee_preference, portfolio: selectedReg.portfolio_preference },
                            { key: "2nd", group: "First preference · Portfolio 2", committee: selectedReg.committee_preference, portfolio: selectedReg.portfolio_preference_alt },
                            { key: "Backup", group: "Second preference", committee: selectedReg.committee_preference_2, portfolio: selectedReg.portfolio_preference_2 },
                          ].map((pref) => {
                            if (!pref.committee || !pref.portfolio) return null;
                            const avail = availabilityFor(pref.committee, pref.portfolio);
                            const alreadyHeld = selectedReg.allotment_status === "allotted"
                              && selectedReg.allotted_committee === pref.committee
                              && selectedReg.allotted_portfolio === pref.portfolio;
                            let buttonClass, statusText, statusClass, disabled;
                            if (alreadyHeld) {
                              buttonClass = "border-[#5E9E22] bg-[#5E9E22] text-white";
                              statusText = "Currently allotted";
                              statusClass = "bg-white/20 text-white";
                              disabled = true;
                            } else if (!avail) {
                              buttonClass = "border-[#E5E5E5] bg-[#F4F9F9] text-[#0B3D66]";
                              statusText = "Availability unknown";
                              statusClass = "bg-white text-[#4A4E69] border border-[#E5E5E5]";
                              disabled = true;
                            } else if (avail.status !== "available" || (avail.slots === 1 && avail.remaining === 0 && !avail.held_by_this)) {
                              buttonClass = "border-[#E5E5E5] bg-[#F4F9F9] text-[#0B3D66]";
                              statusText = "Taken";
                              statusClass = "bg-white text-[#4A4E69] border border-[#E5E5E5]";
                              disabled = true;
                            } else if (avail.slots === 1) {
                              buttonClass = "border-[#F0C36D] bg-[#FEF6E7] text-[#0B3D66]";
                              statusText = "Last slot";
                              statusClass = "bg-white/80 text-[#92400E]";
                              disabled = false;
                            } else {
                              buttonClass = "border-[#A8D58A] bg-[#EAF5E4] text-[#0B3D66]";
                              statusText = `${avail.remaining} left`;
                              statusClass = "bg-white/80 text-[#3F7014]";
                              disabled = false;
                            }
                            return (
                              <button
                                key={pref.key}
                                onClick={() => !disabled && confirmAllotment(pref.committee, pref.portfolio, "")}
                                disabled={disabled}
                                data-testid={`allotment-quickpick-${pref.key}`}
                                className={`flex min-w-[190px] flex-1 flex-col items-start gap-1.5 rounded-xl border p-4 text-left transition-all ${buttonClass} ${
                                  disabled ? "cursor-not-allowed opacity-75" : "hover:shadow-[0_4px_14px_rgba(94,158,34,0.12)]"
                                }`}
                              >
                                <span className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${
                                  alreadyHeld ? "text-white/75" : "text-[#5E9E22]"
                                }`}>
                                  {pref.group}
                                </span>
                                <span className={`text-lg font-semibold leading-tight ${alreadyHeld ? "text-white" : "text-[#0B3D66]"}`}>
                                  {pref.portfolio}
                                </span>
                                <span className={`truncate text-xs ${alreadyHeld ? "text-white/80" : "text-[#4A4E69]"}`}>
                                  {pref.committee}
                                </span>
                                <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass}`}>
                                  {statusText}
                                </span>
                                {avail && avail.slots > 1 && (
                                  <span className={`text-[11px] ${alreadyHeld ? "text-white/75" : "text-[#4A4E69]"}`}>
                                    {avail.allotted_count}/{avail.slots} taken
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#E5E5E5] bg-[#F4F9F9] p-5 sm:p-6">
                        <h4 className="font-display text-2xl font-bold text-[#0B3D66]">Manual allotment</h4>
                        <p className="mt-1 text-sm text-[#4A4E69]">
                          Choose any committee and available portfolio.
                        </p>
                        <div className="mt-4 space-y-4">
                          <div className="space-y-2">
                            <label className="block text-sm font-medium text-[#0B3D66]">Committee</label>
                            <Select
                              value={allotmentCommittee || ""}
                              onValueChange={(v) => {
                                setAllotmentCommittee(v);
                                if (v) loadAllotmentAvailability(v);
                              }}
                              className="w-full"
                            >
                              <SelectTrigger className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] focus:ring-[#5E9E22]">
                                <SelectValue placeholder="Choose a committee" />
                              </SelectTrigger>
                              <SelectContent className="bg-white">
                                {allotmentCommittees.map((c) => (
                                  <SelectItem key={c} value={c}>{c}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <label className="block text-sm font-medium text-[#0B3D66]">Portfolio</label>
                            <Select
                              value={allotmentManualPortfolio}
                              onValueChange={setAllotmentManualPortfolio}
                              disabled={!allotmentCommittee}
                              className="w-full"
                            >
                              <SelectTrigger className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] focus:ring-[#5E9E22] disabled:opacity-50">
                                <SelectValue placeholder={allotmentCommittee ? "Choose a portfolio" : "Choose a committee first"} />
                              </SelectTrigger>
                              <SelectContent className="bg-white">
                                {allotmentCommittee
                                  ? Object.entries(allotmentAvailability[allotmentCommittee] || {}).map(([name, p]) => (
                                      <SelectItem key={name} value={name} disabled={p.status !== "available" || p.remaining === 0}>
                                        {name} ({p.slots} slots, {p.remaining} left)
                                      </SelectItem>
                                    ))
                                  : <SelectItem disabled>Select a committee</SelectItem>}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <label className="block text-sm font-medium text-[#0B3D66]">
                              Note <span className="font-normal text-[#4A4E69]">(optional)</span>
                            </label>
                            <Input
                              value={allotmentNote}
                              onChange={(e) => setAllotmentNote(e.target.value)}
                              placeholder="Why this portfolio…"
                              className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22]"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            <button
                              onClick={() => {
                                if (!allotmentManualPortfolio || !allotmentCommittee) return;
                                confirmAllotment(allotmentCommittee, allotmentManualPortfolio, allotmentNote);
                              }}
                              disabled={allotmentConfirmLoading || !allotmentCommittee || !allotmentManualPortfolio}
                              className="inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-7 py-3 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] disabled:opacity-50"
                            >
                              {allotmentConfirmLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                              {selectedReg.allotment_status === "allotted" ? "Change allotment" : "Confirm allotment"}
                            </button>
                            {selectedReg.allotment_status === "allotted" && (
                              <>
                                <button
                                  onClick={() => resendAllotmentEmail(selectedReg.id)}
                                  disabled={allotmentConfirmLoading}
                                  className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-3 text-sm font-semibold text-[#0B3D66] transition-colors hover:border-[#5E9E22] disabled:opacity-50"
                                >
                                  <Mail className="h-4 w-4" /> Resend confirmation email
                                </button>
                                <button
                                  onClick={() => revokeAllotment(selectedReg.id)}
                                  disabled={allotmentConfirmLoading}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600 transition-colors hover:bg-red-100 hover:text-red-700 disabled:opacity-50"
                                >
                                  <Trash2 className="h-4 w-4" /> Revoke allotment
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Emails sub-section */}
            <section className="mt-8 rounded-2xl border border-[#E5E5E5] bg-white p-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)] sm:p-8" data-testid="admin-emails">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-2xl font-bold text-[#0B3D66]">
                    <Mail className="h-5 w-5 text-[#5E9E22]" /> Email log
                  </h3>
                  <p className="mt-1 text-sm text-[#4A4E69]">All outbound email attempts (SMTP or Brevo).</p>
                </div>
                <button
                  onClick={loadEmailLog}
                  disabled={emailLogLoading}
                  className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 py-2.5 text-sm font-semibold text-[#0B3D66] transition-colors hover:border-[#5E9E22] disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" /> Refresh
                </button>
              </div>

              <div className="mt-5 flex flex-wrap items-end gap-4">
                <div className="min-w-[170px] space-y-2">
                  <label className="block text-sm font-medium text-[#0B3D66]">Status</label>
                  <Select value={emailLogStatus} onValueChange={setEmailLogStatus} className="w-full">
                    <SelectTrigger className="h-12 bg-white border-[#E5E5E5] text-[#0B3D66] focus:ring-[#5E9E22]">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="sent">Sent</SelectItem>
                      <SelectItem value="failed">Failed</SelectItem>
                      <SelectItem value="skipped_limit">Skipped (limit)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-[240px] flex-1 space-y-2">
                  <label className="block text-sm font-medium text-[#0B3D66]">Send test email</label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="you@example.com"
                      value={testEmail}
                      onChange={(e) => setTestEmail(e.target.value)}
                      className="h-12 flex-1 bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22]"
                    />
                    <button
                      onClick={sendTestEmail}
                      disabled={testEmailLoading || !testEmail.trim()}
                      className="inline-flex h-12 items-center justify-center rounded-full bg-[#5E9E22] px-5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] disabled:opacity-50"
                    >
                      {testEmailLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {emailError && (
                <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{emailError}</p>
              )}
              {emailNotice && (
                <p key={emailNoticeKey} className="kv-admin-notice mt-4 rounded-xl border border-[#5E9E22]/30 bg-[#5E9E22]/10 px-4 py-3 text-sm text-[#3F7014]">{emailNotice}</p>
              )}

              <div className="mt-5 overflow-x-auto rounded-xl border border-[#E5E5E5] bg-white">
                <table className="w-full text-sm">
                  <thead className="border-b border-[#E5E5E5] bg-[#F4F9F9]">
                    <tr>
                      <th className={th}>Time</th>
                      <th className={th}>Type</th>
                      <th className={th}>To</th>
                      <th className={th}>Reg ID</th>
                      <th className={th}>Status</th>
                      <th className={`${th} text-left`}>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emailLog.length === 0 && (
                      <tr><td className={`${td} text-[#4A4E69]`} colSpan={6}>No email log entries.</td></tr>
                    )}
                    {emailLog.map((e) => {
                      const statusColor =
                        e.status === "sent"
                          ? "bg-[#5E9E22]/10 text-[#3F7014] border-[#5E9E22]/30"
                          : e.status === "skipped_limit"
                            ? "bg-[#F4F9F9] text-[#4A4E69] border border-[#E5E5E5]"
                            : "bg-red-50 text-red-600 border border-red-100";
                      return (
                        <tr key={e.id} className="border-b border-[#E5E5E5]/60 last:border-0">
                          <td className={td}>
                            {e.created_at ? new Date(e.created_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}
                          </td>
                          <td className={td}>{e.type}</td>
                          <td className={td}>{e.to}</td>
                          <td className={td}>{e.reg_id || "—"}</td>
                          <td className={td}>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${statusColor}`}>{e.status}</span>
                          </td>
                          <td className={`${td} text-[#4A4E69]`}>{e.error || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </TabsContent>

          {/* Interactive Committee Builder Modal */}
          {builderOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="builder-title">
              <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setBuilderOpen(false)} />
              <div className="relative bg-white w-full max-w-md rounded-lg shadow-xl mx-4 my-8 border border-[#E5E5E5]">
                <div className="p-5 border-b border-[#E5E5E5]">
                  <h3 className="font-display text-xl font-bold text-[#0B3D66]" id="builder-title">
                    Create Committee
                  </h3>
                  <button
                    type="button"
                    onClick={() => setBuilderOpen(false)}
                    className="absolute top-5 right-5 rounded-full p-1.5 text-[#4A4E69] hover:text-[#0B3D66] hover:bg-[#E5E5E5] transition-colors"
                    aria-label="Close builder"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="p-5 space-y-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">Committee Name</label>
                    <Input
                      data-testid="builder-committee-name"
                      value={newCommitteeName}
                      onChange={(e) => setNewCommitteeName(e.target.value)}
                      placeholder="Law Commission of India"
                      className="h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">
                      Member / Portfolio Name
                    </label>
                    <div className="flex gap-2">
                      <Input
                        data-testid="builder-member-name"
                        value={memberInput}
                        onChange={(e) => setMemberInput(e.target.value)}
                        placeholder="e.g. Kapil Sibal"
                        className="h-11 bg-white border-[#E5E5E5] text-[#0B3D66] flex-1"
                      />
                      <button
                        type="button"
                        onClick={addMember}
                        disabled={!memberInput.trim()}
                        className="h-11 rounded-full bg-[#5E9E22] px-5 text-sm font-semibold text-white disabled:opacity-50 disabled:hover:bg-[#5E9E22] hover:bg-[#4E861C]"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">Slots</label>
                    <Input
                      type="number"
                      min="1"
                      max="1000"
                      value={memberSlots}
                      onChange={(e) => setMemberSlots(e.target.value)}
                      className="h-11 bg-white border-[#E5E5E5] text-[#0B3D66] w-20"
                    />
                  </div>
                  {committeeMembers.length > 0 && (
                    <div className="space-y-1 border-t border-[#E5E5E5] pt-3">
                      <p className="text-xs font-semibold uppercase tracking-widest text-[#4A4E69]">Members</p>
                      <ul className="space-y-1 max-h-48 overflow-y-auto">
                        {committeeMembers.map((m, i) => (
                          <li key={i} className="flex items-center justify-between p-2 rounded-md bg-[#F4F9F9] border border-[#E5E5E5]/50">
                            <span className="text-sm text-[#0B3D66]">{m.name}</span>
                            <span className="text-xs text-[#4A4E69]">Slots: {m.slots}</span>
                            <button
                              type="button"
                              onClick={() => removeMember(i)}
                              className="rounded p-1 text-red-500 hover:bg-red-50"
                              aria-label={`Remove ${m.name}`}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="p-5 border-t border-[#E5E5E5] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBuilderOpen(false)}
                    className="px-4 py-2 rounded-full text-sm font-medium text-[#4A4E69] bg-white border border-[#E5E5E5] hover:bg-[#F4F9F9] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={submitBuilder}
                    disabled={!newCommitteeName.trim() || !committeeMembers.length || bulkBusy}
                    className="px-6 py-2 rounded-full bg-[#1D9BD8] text-sm font-medium text-white hover:bg-[#1283BC] disabled:opacity-50 disabled:hover:bg-[#1D9BD8] transition-colors"
                  >
                    {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : ""}Create Committee
                  </button>
                </div>
              </div>
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
