import { Trophy, Users, Award, Mic2, GraduationCap, Bus } from "lucide-react";
import { WHY_ATTEND_SRC, WHY_ATTEND_FALLBACK, withFallback } from "@/lib/assets";
import { Reveal } from "@/components/landing/Reveal";

const points = [
  {
    icon: Trophy,
    title: "Cash Prizes",
    text: "Win big — cash prizes across committees reward the sharpest delegates of the conference.",
  },
  {
    icon: Users,
    title: "Quality Committees",
    text: "Seven carefully crafted committees, from UNGA: SOCHUM to a classified crisis cell.",
  },
  {
    icon: Mic2,
    title: "Skills That Stay",
    text: "Sharpen public speaking, negotiation and policy debate — skills that outlast the conference.",
  },
  {
    icon: GraduationCap,
    title: "First-Timer Friendly",
    text: "Never done a MUN? Preparatory mock sessions walk first-time delegates through everything.",
  },
  {
    icon: Award,
    title: "Certificate of Merit",
    text: "Every delegate leaves with an official certificate of merit from Kaanger Valley Academy MUN.",
  },
  {
    icon: Bus,
    title: "Transport Available",
    text: "Hassle-free travel — transport is available for delegates to and from the venue.",
  },
];

export const WhyAttend = () => (
  <section id="why" data-testid="why-section" className="py-20 md:py-32 bg-white">
    <div className="max-w-7xl mx-auto px-6 md:px-12">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <Reveal className="relative">
          <img
            src={WHY_ATTEND_SRC}
            onError={withFallback(WHY_ATTEND_FALLBACK)}
            alt="KVA MUN delegate addressing the committee"
            loading="lazy"
            decoding="async"
            className="rounded-lg w-full object-cover shadow-[0_12px_30px_rgba(94,158,34,0.15)]"
          />
          <div className="absolute -bottom-6 -right-2 sm:-right-6 rounded-lg backdrop-blur-md bg-white/90 shadow-xl px-6 py-4 border border-[#E5E5E5]">
            <p className="font-display text-2xl font-bold text-[#1D9BD8]">Class 6 &ndash; College</p>
            <p className="text-xs uppercase tracking-widest text-[#4A4E69]">Open to all students</p>
          </div>
        </Reveal>
        <div>
          <Reveal>
            <p className="eyebrow text-sm tracking-[0.3em] uppercase text-[#5E9E22] font-semibold mb-4">
              Why Delegates Choose Us
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B3D66] tracking-tight">
              More than a conference — a proving ground
            </h2>
          </Reveal>
          <div className="mt-10 space-y-8">
            {points.map((p, i) => (
              <Reveal
                key={p.title}
                delay={Math.min(i, 5) * 60}
                className="flex gap-5"
                data-testid={`why-${p.title.toLowerCase().replace(/\s/g, "-")}`}
              >
                <div className="reveal-pop flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#5E9E22]/10 text-[#5E9E22]">
                  <p.icon className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-[#0B3D66]">{p.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#4A4E69]">{p.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </div>
  </section>
);
