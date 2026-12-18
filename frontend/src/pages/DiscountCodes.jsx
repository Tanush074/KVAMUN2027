import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { API } from "@/lib/site";

const th = "px-4 py-2 text-left text-xs uppercase tracking-widest text-[#4A4E69] whitespace-nowrap";
const td = "px-4 py-3 text-sm text-[#0B3D66] whitespace-nowrap";

// Admin tab: institutional discount codes (list / add / change / delete).
export default function DiscountCodes({ adminKey }) {
  const headers = { "x-admin-key": adminKey };
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({ code: "", discount_amount: 100, description: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await axios.get(`${API}/admin/discount-codes`, { headers: { "x-admin-key": adminKey } });
      setCodes(data);
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not load discount codes");
    } finally {
      setLoading(false);
    }
  }, [adminKey]);

  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await axios.post(`${API}/admin/discount-codes`, {
        code: draft.code.trim(),
        discount_amount: Number(draft.discount_amount),
        description: draft.description.trim() || null,
      }, { headers });
      setDraft({ code: "", discount_amount: 100, description: "" });
      load();
    } catch (err) {
      const d = err?.response?.data?.detail;
      setError(typeof d === "string" ? d : "Could not save. Code: letters/digits only; amount: whole rupees.");
    }
  };

  const remove = async (code) => {
    if (!window.confirm(`Delete code ${code}? Delegates who already used it keep their discount.`)) return;
    try {
      await axios.delete(`${API}/admin/discount-codes/${encodeURIComponent(code)}`, { headers });
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not delete");
    }
  };

  return (
    <div className="mt-8" data-testid="admin-discounts">
      <form onSubmit={save} className="flex flex-wrap items-end gap-3 rounded-lg border border-[#E5E5E5] bg-white p-4">
        <label className="text-xs text-[#4A4E69]">Code
          <Input required value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                 placeholder="SCHOOL100" className="mt-1 h-10 w-44 uppercase" />
        </label>
        <label className="text-xs text-[#4A4E69]">Discount (&#8377;)
          <Input required type="number" min="1" value={draft.discount_amount}
                 onChange={(e) => setDraft({ ...draft, discount_amount: e.target.value })} className="mt-1 h-10 w-28" />
        </label>
        <label className="text-xs text-[#4A4E69] flex-1 min-w-[180px]">Note (optional)
          <Input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                 placeholder="Which school / partner" className="mt-1 h-10" />
        </label>
        <button type="submit" className="inline-flex h-10 items-center gap-2 rounded-full bg-[#5E9E22] px-5 text-sm font-semibold text-white hover:bg-[#4E861C]">
          <Plus className="h-4 w-4" /> Save code
        </button>
      </form>
      <p className="mt-2 text-xs text-[#4A4E69]">Saving an existing code changes its amount. KVA students never use discount codes.</p>
      {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
      <div className="mt-4 overflow-x-auto rounded-lg border border-[#E5E5E5] bg-white">
        <table className="w-full">
          <thead className="bg-[#F4F9F9]"><tr>
            <th className={th}>Code</th><th className={th}>Discount</th><th className={th}>Note</th><th className={th}>Used</th><th className={th} />
          </tr></thead>
          <tbody>
            {loading && <tr><td className={td} colSpan={5}><Loader2 className="h-4 w-4 animate-spin" /></td></tr>}
            {!loading && codes.length === 0 && <tr><td className={td} colSpan={5}>No codes yet.</td></tr>}
            {codes.map((c) => (
              <tr key={c.code} className="border-t border-[#E5E5E5]">
                <td className={`${td} font-mono`}>{c.code}</td>
                <td className={td}>&#8377;{c.discount_amount}</td>
                <td className={td}>{c.description}</td>
                <td className={td}>{c.uses}</td>
                <td className={td}>
                  <button onClick={() => remove(c.code)} aria-label={`Delete ${c.code}`} className="text-red-500 hover:text-red-700">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
