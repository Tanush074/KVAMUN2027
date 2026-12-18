import { useState } from "react";
import axios from "axios";
import { Lock, Loader2 } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { Input } from "@/components/ui/input";
import { RegisterForm } from "@/components/landing/RegisterForm";
import { WhatsAppFloat } from "@/components/landing/WhatsAppFloat";
import { Footer } from "@/components/landing/Footer";
import { API, useSiteConfig } from "@/lib/site";


export default function KvaRegister() {
  const site = useSiteConfig();
  const [code, setCode] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const unlock = async (e) => {
    e.preventDefault();
    setChecking(true);
    setError("");
    try {
      const { data } = await axios.get(`${API}/kva/verify`, { params: { code } });
      if (data.valid) {
        setUnlocked(true);
      } else {
        setError("That code isn't right. Ask your school coordinator for the KVA access code.");
      }
    } catch {
      setError("Couldn't verify right now. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="App font-body">
      <header className="bg-white border-b border-[#E5E5E5] py-4 px-6 md:px-12">
        <a href="/" data-testid="kva-back-home" className="font-display font-bold text-[#0B3D66] text-lg">
          KVAMUN <span className="text-[#5E9E22]">2027</span>
        </a>
      </header>

      {unlocked ? (
        <RegisterForm kva kvaAccess={code} />
      ) : (
        <section className="min-h-[70vh] flex items-center justify-center bg-[#F4F9F9] px-6 py-20">
          <form
            data-testid="kva-gate-form"
            onSubmit={unlock}
            className="w-full max-w-md rounded-lg bg-white border border-[#E5E5E5] p-10 shadow-[0_4px_20px_rgba(29,155,216,0.08)] text-center"
          >
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-[#5E9E22]/10 text-[#5E9E22]">
              <Lock className="h-5 w-5" />
            </span>
            <h1 className="mt-4 font-display text-2xl font-bold text-[#0B3D66]">KVA Students Only</h1>
            <p className="mt-2 text-sm text-[#4A4E69]">
              This page is for Kaanger Valley Academy students. Enter the access code your school shared
              to unlock the special ₹{site.kva_fee} registration.
            </p>
            <Input
              data-testid="kva-gate-input"
              placeholder="KVA access code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-6 bg-white border-[#E5E5E5] text-[#0B3D66] h-12 uppercase"
            />
            {error && (
              <p data-testid="kva-gate-error" className="mt-3 text-sm text-red-500">{error}</p>
            )}
            <button
              type="submit"
              data-testid="kva-gate-btn"
              disabled={checking || !code}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-6 py-3 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] disabled:opacity-60"
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Unlock Registration"}
            </button>
            <p className="mt-4 text-xs text-[#4A4E69]">
              Not a KVA student?{" "}
              <a href="/#register" className="font-semibold text-[#1D9BD8] underline underline-offset-4">
                Register on the main page
              </a>
            </p>
          </form>
        </section>
      )}

      <Footer />
      <WhatsAppFloat />
      <Toaster position="top-center" richColors />
    </div>
  );
}
