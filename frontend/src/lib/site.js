import { useQuery } from "@tanstack/react-query";
import axios from "axios";

// Where the API lives.
//  - Not set (default): same address as the website ("/api"). Works for the one-server setup,
//    for `npm start` (package.json "proxy"), for Docker, and through tunnels like ngrok.
//  - REACT_APP_BACKEND_URL=https://api.example.com : only when the API is hosted separately.
const BACKEND = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");
export const API = `${BACKEND}/api`;

// Shown until /api/config answers (and if it ever fails), so the page never renders blank prices.
// The real values come from backend/.env — change them there, not here.
const FALLBACK = {
  base_fee: 1199,
  kva_fee: 799,
  fee_label: "Early Bird",
  upi_id: "",
  upi_payee_name: "",
  whatsapp_number: "919179583102",
  contact_email: "kvamun2.0@gmail.com",
  event_dates: "24th\u201325th April 2027",
  event_venue: "Kaanger Valley Academy, Raipur",
  event_start: "2027-04-24T09:00:00+05:30",
};

export const useSiteConfig = () => {
  const { data } = useQuery({
    queryKey: ["site-config"],
    queryFn: async () => (await axios.get(`${API}/config`)).data,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const cfg = { ...FALLBACK, ...(data || {}) };
  return {
    ...cfg,
    waBase: `https://wa.me/${cfg.whatsapp_number}`,
    waLink: (text) => `https://wa.me/${cfg.whatsapp_number}${text ? `?text=${encodeURIComponent(text)}` : ""}`,
    phoneDisplay: formatPhone(cfg.whatsapp_number),
  };
};

// 919179583102 -> +91 91795 83102
const formatPhone = (n) => {
  const d = String(n || "").replace(/\D/g, "");
  return d.length === 12 ? `+${d.slice(0, 2)} ${d.slice(2, 7)} ${d.slice(7)}` : d ? `+${d}` : "";
};
