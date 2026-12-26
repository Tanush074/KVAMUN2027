import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Info, Loader2, RotateCcw, Save } from "lucide-react";
import { Input } from "@/components/ui/input";
import { API } from "@/lib/site";
import { useTimedMessage } from "@/lib/useTimedMessage";

// Admin tab: switch the active registration phase and whole-rupee fees for new registrations.
export default function FeePhaseSettings({ adminKey }) {
  const headers = { "x-admin-key": adminKey };
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice, noticeKey] = useTimedMessage();
  const [current, setCurrent] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [draft, setDraft] = useState({ fee_label: "", base_fee: "", kva_fee: "" });

  const applyData = useCallback((data) => {
    setCurrent(data);
    if (data.defaults) setDefaults(data.defaults);
    setDraft({
      fee_label: data.fee_label ?? "",
      base_fee: String(data.base_fee ?? ""),
      kva_fee: String(data.kva_fee ?? ""),
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axios.get(`${API}/admin/fee-phase`, { headers: { "x-admin-key": adminKey } });
      applyData(data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not load phase settings");
    } finally {
      setLoading(false);
    }
  }, [adminKey, applyData]);

  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const label = draft.fee_label.trim();
    const rawBase = String(draft.base_fee).trim();
    const rawKva = String(draft.kva_fee).trim();
    if (!label) {
      setError("Phase name cannot be empty.");
      return;
    }
    if (!/^\d+$/.test(rawBase) || !/^\d+$/.test(rawKva)) {
      setError("Fees must be whole rupees (0 or more).");
      return;
    }
    setSaving(true);
    try {
      const { data } = await axios.put(
        `${API}/admin/fee-phase`,
        { fee_label: label, base_fee: Number(rawBase), kva_fee: Number(rawKva) },
        { headers },
      );
      applyData(data);
      setNotice(
        `Saved. New registrations now use "${data.fee_label}" — Delegate ₹${data.base_fee}, KVA ₹${data.kva_fee}. ` +
        "Existing registrations are unchanged.",
      );
    } catch (err) {
      const d = err?.response?.data?.detail;
      setError(typeof d === "string" ? d : "Could not save. Use a short phase name and whole-rupee fees.");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!window.confirm("Reset to the server (Render env) defaults? Existing registrations will not change.")) return;
    setError("");
    setNotice("");
    setResetting(true);
    try {
      const { data } = await axios.delete(`${API}/admin/fee-phase`, { headers });
      applyData(data);
      setNotice(`Using server defaults: "${data.fee_label}" — Delegate ₹${data.base_fee}, KVA ₹${data.kva_fee}.`);
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not reset phase settings");
    } finally {
      setResetting(false);
    }
  };

  const busy = saving || resetting;

  return (
    <div className="mt-8 max-w-3xl" data-testid="admin-fee-phase">
      <div className="rounded-xl border border-[#E5E5E5] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0B3D66]">Registration phase &amp; fees</h2>
            <p className="mt-1 max-w-2xl text-sm text-[#4A4E69]">
              Change the phase name and fees whenever registrations move to the next phase. New registrations use
              these values; every existing registration keeps the fee and phase it registered with.
            </p>
          </div>
          {current && (
            <span
              data-testid="fee-phase-status"
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                current.is_custom
                  ? "bg-[#EAF5E4] text-[#3F7014]"
                  : "border border-[#E5E5E5] bg-[#F4F9F9] text-[#4A4E69]"
              }`}
            >
              {current.is_custom ? "Admin override active" : "Using server defaults"}
            </span>
          )}
        </div>

        {loading ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-[#4A4E69]">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading phase settings...
          </div>
        ) : current && (
          <form onSubmit={save} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="text-xs font-semibold text-[#4A4E69]">
                Phase name
                <Input
                  data-testid="fee-phase-label"
                  required
                  maxLength={40}
                  value={draft.fee_label}
                  onChange={(e) => setDraft({ ...draft, fee_label: e.target.value })}
                  placeholder="Early Bird / Regular"
                  className="mt-1 h-11 text-[#0B3D66]"
                />
              </label>
              <label className="text-xs font-semibold text-[#4A4E69]">
                Delegate fee (&#8377;)
                <Input
                  data-testid="fee-phase-base"
                  required
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={draft.base_fee}
                  onChange={(e) => setDraft({ ...draft, base_fee: e.target.value })}
                  className="mt-1 h-11 text-[#0B3D66]"
                />
              </label>
              <label className="text-xs font-semibold text-[#4A4E69]">
                KVA student fee (&#8377;)
                <Input
                  data-testid="fee-phase-kva"
                  required
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={draft.kva_fee}
                  onChange={(e) => setDraft({ ...draft, kva_fee: e.target.value })}
                  className="mt-1 h-11 text-[#0B3D66]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                data-testid="fee-phase-save"
                disabled={busy}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#5E9E22] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#4E861C] disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save phase &amp; fees
              </button>
              {current.is_custom && (
                <button
                  type="button"
                  onClick={reset}
                  data-testid="fee-phase-reset"
                  disabled={busy}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-5 text-sm font-semibold text-[#0B3D66] transition-colors hover:border-[#5E9E22] disabled:opacity-60"
                >
                  {resetting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                  Use server defaults
                </button>
              )}
            </div>

            <p data-testid="fee-phase-current" className="text-xs text-[#4A4E69]">
              Live on website: <strong className="text-[#0B3D66]">{current.fee_label}</strong>
              {" · "}Delegate &#8377;{current.base_fee}
              {" · "}KVA &#8377;{current.kva_fee}
              {current.updated_at ? ` · updated ${new Date(current.updated_at).toLocaleString("en-IN")}` : ""}
            </p>
          </form>
        )}

        {defaults && (
          <div className="mt-5 flex items-start gap-2 rounded-lg border border-[#D3E6F3] bg-[#EDF6FB] px-4 py-3 text-xs text-[#0B3D66]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D9BD8]" />
            <span>
              Server defaults (Render env): <strong>{defaults.fee_label}</strong> · Delegate &#8377;{defaults.base_fee} ·
              KVA &#8377;{defaults.kva_fee}. Saving here overrides them for new registrations until you reset.
              Discount codes subtract a fixed rupee amount from the current fee.
            </span>
          </div>
        )}

        {notice && (
          <p key={noticeKey} data-testid="fee-phase-notice" className="kv-admin-notice mt-4 rounded-lg border border-[#5E9E22]/30 bg-[#5E9E22]/10 px-4 py-3 text-sm text-[#3F7014]">
            {notice}
          </p>
        )}
        {error && (
          <p data-testid="fee-phase-error" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
