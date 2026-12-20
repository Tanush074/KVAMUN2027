import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { BadgeCheck, Loader2, Users, Trophy, Megaphone, MessageCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { API, useSiteConfig } from "@/lib/site";
import { Reveal } from "@/components/landing/Reveal";


const inputCls =
  "bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22] h-12";

const perks = [
  {
    icon: Users,
    title: "8 Delegates = Free Delegation",
    text: "Bring 8 delegates from your school and your own delegation fee is waived entirely.",
  },
  {
    icon: Trophy,
    title: "Best CA — Cash Prize & Memento",
    text: "The best Campus Ambassador of the season takes home a cash prize and a memento.",
  },
  {
    icon: Megaphone,
    title: "Lead Your Campus",
    text: "Represent KVAMUN 2027 at your school and build real organising experience.",
  },
];

export const CampusAmbassador = () => {
  const site = useSiteConfig();
  const [form, setForm] = useState({
    full_name: "",
    grade: "",
    school: "",
    phone: "",
    email: "",
    experience: "",
    why_join: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.why_join.trim().length < 2) {
      toast.error("Tell us briefly why you want to join");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await axios.post(`${API}/campus-ambassadors`, {
        ...form,
        experience: form.experience.trim(),
      });
      setDone(data);
      toast.success("Application received!");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Submission failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="ambassador" data-testid="ambassador-section" className="py-20 md:py-32 bg-white">
      <div className="max-w-7xl mx-auto px-6 md:px-12">
        <Reveal>
          <p className="eyebrow text-sm tracking-[0.3em] uppercase text-[#5E9E22] font-semibold mb-4">
            Campus Ambassador Program
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B3D66] tracking-tight max-w-2xl">
            Lead your campus to the podium
          </h2>
          <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:text-base text-[#4A4E69]">
            <span>For CA applications, contact</span>
            <a
              data-testid="ca-contact-link"
              href={site.waBase}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#5E9E22] hover:text-[#4E861C] transition-colors"
            >
              <MessageCircle className="h-4 w-4" /> Vaishnavi Mishra — +91 91795 83102
            </a>
            <span>or</span>
            <a
              data-testid="ca-contact-link-2"
              href="https://wa.me/919752392370"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#5E9E22] hover:text-[#4E861C] transition-colors"
            >
              <MessageCircle className="h-4 w-4" /> Sandeepan Chakraborty — +91 97523 92370
            </a>
          </p>
        </Reveal>
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          {perks.map((p, i) => (
            <Reveal key={p.title} delay={Math.min(i, 2) * 80} className="h-full">
              <div
                data-testid={`ca-perk-${p.title.slice(0, 12).toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                className="h-full rounded-lg bg-[#F4F9F9] border border-[#E5E5E5] p-8 transition-all duration-300 hover:-translate-y-2 hover:border-[#5E9E22] hover:shadow-[0_12px_30px_rgba(94,158,34,0.15)]"
              >
                <div className="reveal-pop flex h-12 w-12 items-center justify-center rounded-lg bg-[#5E9E22]/10 text-[#5E9E22]">
                  <p.icon className="h-6 w-6" />
                </div>
                <h3 className="mt-6 font-display text-xl font-bold text-[#0B3D66]">{p.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#4A4E69]">{p.text}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="mt-16 max-w-4xl">
          {done ? (
            <div
              data-testid="ca-success"
              className="rounded-lg bg-white border border-[#5E9E22]/40 p-10 text-center shadow-[0_12px_30px_rgba(94,158,34,0.15)]"
            >
              <BadgeCheck className="kv-pop mx-auto h-14 w-14 text-[#5E9E22]" />
              <h3 className="mt-4 font-display text-2xl font-bold text-[#0B3D66]">
                Application received, {done.full_name.split(" ")[0]}!
              </h3>
              <p className="mt-3 text-[#4A4E69] text-sm sm:text-base max-w-md mx-auto">
                Our team will reach out on WhatsApp with your Campus Ambassador kit and referral details.
              </p>
            </div>
          ) : (
            <form
              data-testid="ca-form"
              onSubmit={submit}
              className="rounded-lg bg-white border border-[#E5E5E5] p-8 sm:p-10 shadow-[0_4px_20px_rgba(29,155,216,0.08)]"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="ca_name" className="text-[#0B3D66]">Name</Label>
                  <Input id="ca_name" data-testid="ca-input-name" required placeholder="Aarav Sharma"
                    value={form.full_name} onChange={set("full_name")} className={inputCls} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ca_grade" className="text-[#0B3D66]">Grade</Label>
                  <Input id="ca_grade" data-testid="ca-input-grade" required placeholder="Class 11"
                    value={form.grade} onChange={set("grade")} className={inputCls} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ca_school" className="text-[#0B3D66]">School</Label>
                  <Input id="ca_school" data-testid="ca-input-school" required placeholder="Kaanger Valley Academy"
                    value={form.school} onChange={set("school")} className={inputCls} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ca_phone" className="text-[#0B3D66]">Contact Number</Label>
                  <Input id="ca_phone" type="tel" data-testid="ca-input-phone" required placeholder="+91 98XXXXXX01"
                    value={form.phone} onChange={set("phone")} className={inputCls} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="ca_email" className="text-[#0B3D66]">Email</Label>
                  <Input id="ca_email" type="email" data-testid="ca-input-email" required placeholder="you@school.edu"
                    value={form.email} onChange={set("email")} className={inputCls} />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="ca_experience" className="text-[#0B3D66]">
                    Previous MUN / CA / OC Experience
                  </Label>
                  <Textarea id="ca_experience" data-testid="ca-input-experience" required
                    placeholder="e.g. Delegate at ABC MUN 2025, OC member at XYZ... (write 'None' if first time)"
                    value={form.experience} onChange={set("experience")}
                    className="bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22] min-h-24" />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="ca_why" className="text-[#0B3D66]">Why join us?</Label>
                  <Textarea id="ca_why" data-testid="ca-input-why" required
                    placeholder="What makes you the right Campus Ambassador for your school?"
                    value={form.why_join} onChange={set("why_join")}
                    className="bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22] min-h-24" />
                </div>
              </div>
              <div className="mt-8 flex justify-end">
                <button
                  type="submit"
                  data-testid="ca-submit-btn"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-full bg-[#5E9E22] px-10 py-4 text-white font-semibold transition-all duration-300 hover:bg-[#4E861C] hover:scale-105 disabled:opacity-60 disabled:hover:scale-100 focus:outline-none focus:ring-2 focus:ring-[#5E9E22] focus:ring-offset-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
                    </>
                  ) : (
                    "Apply as Campus Ambassador"
                  )}
                </button>
              </div>
              <p className="mt-4 text-sm text-[#4A4E69] text-center">
                Need to change an application you already sent?{" "}
                <a
                  data-testid="ca-change-link"
                  href={site.waLink("Hello! I need to change my Campus Ambassador application. My name is: ")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#5E9E22] hover:text-[#4E861C] underline underline-offset-4"
                >
                  Message us on WhatsApp
                </a>
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
