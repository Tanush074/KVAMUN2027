import { useEffect, useState } from "react";
import { CalendarDays, MapPin, ArrowRight, Lock } from "lucide-react";
import { ContactMenu } from "./ContactMenu";
import { DEFAULT_WA_TEXT } from "./contacts";
import { LOGO_SRC, MUN_GUIDE_URL } from "@/lib/assets";
import { useSiteConfig } from "@/lib/site";

function useCountdown(target) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, target.getTime() - now);
  return {
    live: diff > 0,
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff / 3600000) % 24),
    minutes: Math.floor((diff / 60000) % 60),
    seconds: Math.floor((diff / 1000) % 60),
  };
}

const CountUnit = ({ value, label }) => (
  <div className="flex min-w-0 flex-1 flex-col items-center sm:flex-none" data-testid={`countdown-${label}`}>
    <span className="font-display text-2xl sm:text-4xl font-bold text-white tabular-nums">
      {String(value).padStart(2, "0")}
    </span>
    <span className="text-[9px] sm:text-xs uppercase tracking-[0.2em] sm:tracking-widest text-[#A9E2F5]">{label}</span>
  </div>
);

export const Hero = ({ onRegister, onKvaRegister }) => {
  const site = useSiteConfig();
  const cd = useCountdown(new Date(site.event_start));
  return (
    <section
      id="home"
      data-testid="hero-section"
      className="relative min-h-[92vh] flex items-center overflow-hidden"
    >
      <img
        src="/images/mun-hero-bg.jpg"
        alt="KVA MUN delegates with certificates"
        width="1249"
        height="553"
        fetchPriority="high"
        decoding="async"
        className="hero-bg absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0B3D66]/90 via-[#0B3D66]/70 to-[#1D9BD8]/50" />
      <div className="relative max-w-7xl mx-auto px-6 md:px-12 py-28 w-full">
        <div className="max-w-3xl">
          <img
            src={LOGO_SRC}
            alt="KVAMUN crest"
            width="168"
            height="168"
            data-testid="hero-crest"
            className="kv-in h-20 w-20 sm:h-24 sm:w-24 rounded-full object-cover ring-2 ring-white/40 shadow-xl mb-8"
          />
          <p className="eyebrow eyebrow-light kv-in text-sm tracking-[0.3em] uppercase text-[#A9E2F5] mb-6 font-medium" style={{ "--d": "80ms" }}>
            Raipur &bull; Chhattisgarh
          </p>
          <h1
            data-testid="hero-title"
            className="kv-in font-display text-5xl sm:text-6xl lg:text-7xl font-bold text-white tracking-tight leading-[1.05]"
            style={{ "--d": "150ms" }}
          >
            Kaanger Valley Academy Model United Nations{" "}
            <span className="text-[#A9E2F5]">2027</span>
          </h1>
          <div className="kv-in mt-8 flex flex-wrap items-center gap-x-8 gap-y-3 text-white/90" style={{ "--d": "260ms" }}>
            <span className="inline-flex items-center gap-2" data-testid="hero-dates">
              <CalendarDays className="h-5 w-5 text-[#5E9E22]" />
              {site.event_dates}
            </span>
            <a
              className="inline-flex items-center gap-2 hover:text-[#A9E2F5] transition-colors"
              data-testid="hero-venue"
              href="https://maps.app.goo.gl/Gi1aoJT4WUDwu8R97"
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPin className="h-5 w-5 text-[#5E9E22]" />
              {site.event_venue}
            </a>
          </div>
          <p className="kv-in mt-6 text-base sm:text-lg text-white/80 leading-relaxed max-w-xl" style={{ "--d": "330ms" }}>
            Two days of diplomacy, debate and decisive leadership. Seven committees.
            Cash prizes, quality committees and a certificate of merit await.
          </p>
          <div className="kv-in mt-10 flex flex-wrap gap-4" style={{ "--d": "400ms" }}>
            <button
              data-testid="hero-register-btn"
              onClick={onRegister}
              className="btn-sheen btn-sheen-auto inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-8 py-4 text-white font-semibold transition-all duration-300 hover:bg-[#4E861C] hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#5E9E22] focus:ring-offset-2"
            >
              Register Now <ArrowRight className="h-4 w-4" />
            </button>
            <button
              data-testid="hero-kva-btn"
              onClick={onKvaRegister}
              className="inline-flex items-center gap-2 rounded-full border border-[#5E9E22] px-8 py-4 text-[#5E9E22] font-semibold transition-all duration-300 hover:bg-[#5E9E22] hover:text-white hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#5E9E22] focus:ring-offset-2"
            >
              KVA Students <Lock className="h-4 w-4" />
            </button>
            <ContactMenu text={DEFAULT_WA_TEXT} />
          </div>
          <p className="kv-in mt-4 text-sm text-white/70" style={{ "--d": "460ms" }}>
            Kaanger Valley Academy students pay &#8377;{site.kva_fee} — use the{" "}
            <span className="font-semibold text-[#A9E2F5]">KVA Students</span> button.
          </p>
          {MUN_GUIDE_URL && (
          <p className="kv-in mt-6 text-sm text-white/80" style={{ "--d": "520ms" }}>
            First time at a MUN?{" "}
            <a
              data-testid="mun-guide-link"
              href={MUN_GUIDE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#A9E2F5] hover:text-white underline underline-offset-4"
            >
              Learn what an MUN is and how it works
            </a>
          </p>
          )}
          <div className="kv-in mt-10 flex w-full max-w-md items-center justify-between gap-1 rounded-2xl bg-white/10 backdrop-blur-md px-4 py-4 border border-white/15 sm:mt-14 sm:inline-flex sm:w-auto sm:max-w-none sm:justify-start sm:gap-8 sm:px-8 sm:py-5" style={{ "--d": "600ms" }}>
            {cd.live ? (
              <>
                <CountUnit value={cd.days} label="days" />
                <span className="text-lg sm:text-2xl text-[#A9E2F5] font-display">:</span>
                <CountUnit value={cd.hours} label="hours" />
                <span className="text-lg sm:text-2xl text-[#A9E2F5] font-display">:</span>
                <CountUnit value={cd.minutes} label="mins" />
                <span className="text-lg sm:text-2xl text-[#A9E2F5] font-display">:</span>
                <CountUnit value={cd.seconds} label="secs" />
              </>
            ) : (
              <span data-testid="countdown-open" className="font-display text-2xl sm:text-3xl font-bold text-white">
                {site.fee_label} Registrations <span className="text-[#A9E2F5]">Open Now</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
