import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Info, Loader2, Tag } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { TermsContent } from "@/components/landing/TermsContent";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PaymentStep } from "@/components/landing/PaymentStep";
import { Reveal } from "@/components/landing/Reveal";
import { API, useSiteConfig } from "@/lib/site";


// Only used until the live committee list loads from the server (committees are managed in /admin).
const DEFAULT_COMMITTEES = [
  "UN Trade And Development",
  "UNGA: SOCHUM",
  "Lok Sabha",
  "Law Commission of India",
  "IPL Auction",
  "Continuous Crisis Committee (CCC)",
  "International Press",
];

const inputCls =
  "bg-white border-[#E5E5E5] text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus-visible:ring-[#5E9E22] h-12";
const cardCls =
  "rounded-2xl border border-[#E5E5E5] bg-white p-6 sm:p-8 shadow-[0_4px_20px_rgba(29,155,216,0.08)]";

export const RegisterForm = ({ kva = false, kvaAccess = "" }) => {
  const site = useSiteConfig();
  const BASE_FEE = kva ? site.kva_fee : site.base_fee;
  const formRef = useRef(null);
  const sectionRef = useRef(null);
  const [matrix, setMatrix] = useState(null);
  const committees = matrix?.committees?.length ? matrix.committees.map((c) => c.name) : DEFAULT_COMMITTEES;

  useEffect(() => {
    axios.get(`${API}/portfolio-matrix`).then(({ data }) => setMatrix(data)).catch(() => {});
  }, []);

  // Show every active portfolio in the committee (including reserved and allotted
  // ones); delegates only state preferences and final allotment is by the Secretariat.
  const portfolioOptions = (committee) => {
    if (!matrix || !committee) return [];
    const c = matrix.committees.find((x) => x.name === committee);
    if (!c) return [];
    return c.groups.flatMap((g) =>
      g.items
        .filter((i) => i.status !== "inactive")
        .map((i) => i.name)
    );
  };
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    guardian_name: "",
    guardian_phone: "",
    institution: "",
    committee_preference: "",
    committee_preference_2: "",
    portfolio_preference: "",
    portfolio_preference_alt: "",
    portfolio_preference_2: "",
    discount_code: "",
    referred_by: "",
    previous_mun_experience: "",
  });
  const [discount, setDiscount] = useState(null); // {valid, discount_amount, fee_due}
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [termsShake, setTermsShake] = useState(0);
  const termsRef = useRef(null);
  const experienceRef = useRef(null);
  const [done, setDone] = useState(null);

  // After registration, bring the delegate back to the top of the registration
  // section so the heading, success message, and payment card are all visible.
  useEffect(() => {
    if (!done) return undefined;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      sectionRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [done]);

  useEffect(() => {
    const code = form.discount_code.trim();
    if (code.length < 3) {
      setDiscount(null);
      return;
    }
    const t = setTimeout(async () => {
      setChecking(true);
      try {
        const { data } = await axios.get(`${API}/discount-codes/validate`, {
          params: { code, kva },
        });
        setDiscount(data);
      } catch {
        setDiscount(null);
      } finally {
        setChecking(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [form.discount_code, kva]);

  const feeDue = discount?.valid ? discount.fee_due : BASE_FEE;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.committee_preference) {
      toast.error("Please choose your first committee preference");
      return;
    }
    if (form.portfolio_preference.trim().length < 2) {
      toast.error("Please choose your portfolio preference 1");
      return;
    }
    if (form.portfolio_preference_alt.trim().length < 2) {
      toast.error("Please choose your portfolio preference 2 for your first committee");
      return;
    }
    if (form.committee_preference_2 && form.portfolio_preference_2.trim().length < 2) {
      toast.error("Please choose a portfolio preference for your second committee");
      return;
    }
    if (form.previous_mun_experience.trim().length < 2) {
      toast.error("Please share your previous MUN experience, or write NA if you have none");
      experienceRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      document.getElementById("previous_mun_experience")?.focus({ preventScroll: true });
      return;
    }
    if (!termsAccepted) {
      setTermsError(true);
      setTermsShake((n) => n + 1);
      termsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error("Please accept the Terms & Conditions to continue");
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await axios.post(`${API}/registrations`, {
        ...form,
        is_kva: kva,
        kva_access: kva ? kvaAccess : null,
        agreed_to_terms: termsAccepted,
        committee_preference_2: form.committee_preference_2 || null,
        portfolio_preference: form.portfolio_preference.trim(),
        portfolio_preference_alt: form.portfolio_preference_alt.trim(),
        portfolio_preference_2: form.portfolio_preference_2.trim() || null,
        discount_code: form.discount_code.trim() || null,
        referred_by: form.referred_by.trim() || null,
        previous_mun_experience: form.previous_mun_experience.trim(),
      });
      setDone(data);
      toast.success("Registration received!");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section ref={sectionRef} id="register" data-testid="register-section" className="py-20 md:py-32 bg-[#F4F9F9]">
      <div className="max-w-4xl mx-auto px-6 md:px-12" ref={formRef}>
        <Reveal>
          <p className="eyebrow text-sm tracking-[0.3em] uppercase text-[#5E9E22] font-semibold mb-4">
            KVAMUN 2027
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B3D66] tracking-tight">
            {kva ? "KVA student registration" : "Delegate registration"}
          </h2>
          <p className="mt-3 text-[#4A4E69] text-sm sm:text-base">
            Fill in your details and committee preferences. It takes about two minutes.
          </p>
          {kva && (
            <p className="mt-2 text-[#4A4E69] text-sm sm:text-base">
              Special {site.fee_label.toLowerCase()} fee for KVA students: <strong className="text-[#0B3D66]">&#8377;{site.kva_fee}</strong>
            </p>
          )}
          {!kva && (
            <p className="mt-2 text-[#4A4E69] text-sm sm:text-base">
              Studying at Kaanger Valley Academy?{" "}
              <a href="/kva" data-testid="kva-page-link" className="font-semibold text-[#5E9E22] hover:text-[#4E861C] underline underline-offset-4">
                Register on the KVA students page
              </a>{" "}
              for the special &#8377;{site.kva_fee} fee.
            </p>
          )}
        </Reveal>

        {done ? (
          <PaymentStep reg={done} submitLabel="Submit registration" />
        ) : (
          <form data-testid="registration-form" onSubmit={submit} className="mt-10 space-y-6">
            {/* Your details */}
            <div className={cardCls}>
              <h3 className="font-display text-2xl sm:text-[1.7rem] font-bold text-[#0B3D66]">Your details</h3>
              <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                <div className="space-y-2">
                  <Label htmlFor="full_name" className="text-[#0B3D66]">Full name</Label>
                  <Input
                    id="full_name"
                    data-testid="input-full-name"
                    required
                    placeholder="Aarav Sharma"
                    value={form.full_name}
                    onChange={set("full_name")}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-[#0B3D66]">Email address</Label>
                  <Input
                    id="email"
                    type="email"
                    data-testid="input-email"
                    required
                    placeholder="you@school.edu"
                    value={form.email}
                    onChange={set("email")}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-[#0B3D66]">Phone / WhatsApp number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    data-testid="input-phone"
                    required
                    placeholder="+91 98XXXXXX01"
                    value={form.phone}
                    onChange={set("phone")}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="institution" className="text-[#0B3D66]">Class &amp; school / college</Label>
                  <Input
                    id="institution"
                    data-testid="input-institution"
                    required
                    placeholder="Class 11, Kaanger Valley Academy"
                    value={form.institution}
                    onChange={set("institution")}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="guardian_name" className="text-[#0B3D66]">Guardian&rsquo;s name</Label>
                  <Input
                    id="guardian_name"
                    data-testid="input-guardian-name"
                    required
                    placeholder="Parent / guardian full name"
                    value={form.guardian_name}
                    onChange={set("guardian_name")}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="guardian_phone" className="text-[#0B3D66]">Guardian&rsquo;s contact number</Label>
                  <Input
                    id="guardian_phone"
                    type="tel"
                    data-testid="input-guardian-phone"
                    required
                    placeholder="+91 98XXXXXX01"
                    value={form.guardian_phone}
                    onChange={set("guardian_phone")}
                    className={inputCls}
                  />
                  <p className="text-xs leading-relaxed text-[#4A4E69]">
                    Required for delegates under 18. We only use it in an emergency.
                  </p>
                </div>
              </div>
            </div>

            {/* Committee preferences */}
            <div data-testid="preferences-section" className={cardCls}>
              <h3 className="font-display text-2xl sm:text-[1.7rem] font-bold text-[#0B3D66]">
                Committee preferences
              </h3>
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#A8D58A]/50 bg-[#EAF5E4] px-4 py-3 sm:px-5">
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#5E9E22]" aria-hidden="true" />
                <p className="text-sm sm:text-base leading-relaxed text-[#0B3D66]">
                  A <strong className="font-semibold">portfolio</strong> is the country, person or role you represent,
                  e.g. India, USA, Photographer.{" "}
                  <a
                    href="/matrix"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="portfolio-matrix-link"
                    className="font-semibold text-[#5E9E22] underline underline-offset-4 hover:text-[#4E861C]"
                  >
                    View the Portfolio Matrix
                  </a>{" "}
                  to explore all committees and portfolios.
                </p>
              </div>

              <p className="mt-5 text-sm font-semibold text-[#5E9E22]">First preference</p>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-4">
                <div className="space-y-2">
                  <Label htmlFor="committee_preference" className="text-[#0B3D66]">
                    Committee preference 1
                  </Label>
                  <Select
                    value={form.committee_preference}
                    onValueChange={(v) => setForm((f) => ({
                      ...f,
                      committee_preference: v,
                      portfolio_preference: "",
                      portfolio_preference_alt: "",
                    }))}
                  >
                    <SelectTrigger id="committee_preference" data-testid="select-committee" className={inputCls}>
                      <SelectValue placeholder="Choose a committee" />
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                      {committees.map((c) => (
                        <SelectItem key={c} value={c} data-testid={`committee-option-${c.toLowerCase().replace(/[^a-z]/g, "-")}`}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="portfolio_preference" className="text-[#0B3D66]">
                    Portfolio preference 1
                  </Label>
                  {portfolioOptions(form.committee_preference).length > 0 ? (
                    <Select
                      value={form.portfolio_preference}
                      onValueChange={(v) => setForm((f) => ({ ...f, portfolio_preference: v }))}
                    >
                      <SelectTrigger id="portfolio_preference" data-testid="input-portfolio" className={inputCls}>
                        <SelectValue placeholder="Choose a portfolio" />
                      </SelectTrigger>
                      <SelectContent className="bg-white max-h-72">
                        {portfolioOptions(form.committee_preference).map((p) => (
                          <SelectItem key={p} value={p} data-testid={`portfolio-option-${p.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="portfolio_preference"
                      data-testid="input-portfolio"
                      required
                      placeholder="e.g. India, USA"
                      value={form.portfolio_preference}
                      onChange={set("portfolio_preference")}
                      className={inputCls}
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="portfolio_preference_alt" className="text-[#0B3D66]">
                    Portfolio preference 2
                  </Label>
                  {portfolioOptions(form.committee_preference).length > 0 ? (
                    <Select
                      value={form.portfolio_preference_alt}
                      onValueChange={(v) => setForm((f) => ({ ...f, portfolio_preference_alt: v }))}
                    >
                      <SelectTrigger id="portfolio_preference_alt" data-testid="input-portfolio-alt" className={inputCls}>
                        <SelectValue placeholder="Choose a backup portfolio" />
                      </SelectTrigger>
                      <SelectContent className="bg-white max-h-72">
                        {portfolioOptions(form.committee_preference)
                          .filter((p) => p !== form.portfolio_preference)
                          .map((p) => (
                            <SelectItem key={p} value={p} data-testid={`portfolio-alt-option-${p.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}>
                              {p}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="portfolio_preference_alt"
                      data-testid="input-portfolio-alt"
                      required
                      placeholder="e.g. India, USA"
                      value={form.portfolio_preference_alt}
                      onChange={set("portfolio_preference_alt")}
                      className={inputCls}
                    />
                  )}
                </div>
              </div>

              <p className="mt-6 text-sm font-semibold text-[#5E9E22]">
                Second preference{" "}
                <span className="font-normal text-xs text-[#4A4E69]">(optional)</span>
              </p>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-4">
                <div className="space-y-2">
                  <Label htmlFor="committee_preference_2" className="text-[#0B3D66]">
                    Committee preference 2
                  </Label>
                  <Select
                    value={form.committee_preference_2}
                    onValueChange={(v) => setForm((f) => ({
                      ...f,
                      committee_preference_2: v,
                      portfolio_preference_2: "",
                    }))}
                  >
                    <SelectTrigger id="committee_preference_2" data-testid="select-committee-2" className={inputCls}>
                      <SelectValue placeholder="Choose a committee" />
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                      {committees
                        .filter((c) => c !== form.committee_preference)
                        .map((c) => (
                          <SelectItem key={c} value={c} data-testid={`committee-2-option-${c.toLowerCase().replace(/[^a-z]/g, "-")}`}>
                            {c}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="portfolio_preference_2" className="text-[#0B3D66]">
                    Portfolio preference
                  </Label>
                  {portfolioOptions(form.committee_preference_2).length > 0 ? (
                    <Select
                      value={form.portfolio_preference_2}
                      onValueChange={(v) => setForm((f) => ({ ...f, portfolio_preference_2: v }))}
                      disabled={!form.committee_preference_2}
                    >
                      <SelectTrigger id="portfolio_preference_2" data-testid="input-portfolio-2" className={`${inputCls} disabled:opacity-50`}>
                        <SelectValue placeholder={form.committee_preference_2 ? "Choose a portfolio" : "Choose a committee first"} />
                      </SelectTrigger>
                      <SelectContent className="bg-white max-h-72">
                        {portfolioOptions(form.committee_preference_2).map((p) => (
                          <SelectItem key={p} value={p} data-testid={`portfolio-2-option-${p.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="portfolio_preference_2"
                      data-testid="input-portfolio-2"
                      required={!!form.committee_preference_2}
                      disabled={!form.committee_preference_2}
                      placeholder={form.committee_preference_2 ? "e.g. India, USA" : "Choose a committee first"}
                      value={form.portfolio_preference_2}
                      onChange={set("portfolio_preference_2")}
                      className={`${inputCls} disabled:opacity-50`}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Additional information */}
            <div className={cardCls}>
              <h3 className="font-display text-2xl sm:text-[1.7rem] font-bold text-[#0B3D66]">
                Additional information
              </h3>
              <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
                <div className={`space-y-2 ${kva ? "md:col-span-2" : ""}`}>
                  <Label htmlFor="referred_by" className="text-[#0B3D66]">
                    Referred by <span className="text-[#4A4E69] font-normal">(optional)</span>
                  </Label>
                  <Input
                    id="referred_by"
                    data-testid="input-referred-by"
                    maxLength={200}
                    placeholder="Friend, teacher or ambassador's name"
                    value={form.referred_by}
                    onChange={set("referred_by")}
                    className={inputCls}
                  />
                </div>
                {!kva && (
                  <div className="space-y-2">
                    <Label htmlFor="discount_code" className="text-[#0B3D66]">
                      Institutional discount code <span className="text-[#4A4E69] font-normal">(optional)</span>
                    </Label>
                    <div className="relative">
                      <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4E69]/50" />
                      <Input
                        id="discount_code"
                        data-testid="input-discount-code"
                        placeholder="Enter code"
                        value={form.discount_code}
                        onChange={set("discount_code")}
                        className={`${inputCls} pl-10 uppercase`}
                      />
                      {checking && (
                        <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-[#1D9BD8]" />
                      )}
                    </div>
                    {discount?.valid && (
                      <p data-testid="discount-valid-msg" className="text-sm text-[#5E9E22] font-medium">
                        Code applied — &#8377;{discount.discount_amount} off
                      </p>
                    )}
                    {discount && !discount.valid && form.discount_code.trim().length >= 3 && !checking && (
                      <p data-testid="discount-invalid-msg" className="text-sm text-red-500">
                        This code isn&rsquo;t valid
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-2 md:col-span-2" ref={experienceRef}>
                  <Label htmlFor="previous_mun_experience" className="text-[#0B3D66]">
                    Previous MUN experience <span className="text-[#5E9E22] font-semibold">*</span>
                  </Label>
                  <Textarea
                    id="previous_mun_experience"
                    data-testid="input-previous-mun-experience"
                    required
                    minLength={2}
                    maxLength={1000}
                    aria-required="true"
                    placeholder="e.g. KVAMUN 2026, Yale MUN 2025, Harvard MUN 2024 — write NA if this is your first MUN"
                    value={form.previous_mun_experience}
                    onChange={set("previous_mun_experience")}
                    className={inputCls}
                  />
                  <p className="text-xs leading-relaxed text-[#4A4E69]">
                    List any past MUNs, conferences, or organising roles you have been part of. If you have no
                    prior experience, simply write <strong className="text-[#0B3D66]">NA</strong>.
                  </p>
                  <div className="flex items-start gap-3 rounded-xl border border-[#A8D58A]/50 bg-[#EAF5E4] px-4 py-3">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5E9E22]" aria-hidden="true" />
                    <p className="text-xs leading-relaxed text-[#0B3D66] sm:text-sm">
                      <strong className="font-semibold">Recommended:</strong> Writing your previous MUN experience
                      in detail is highly encouraged — it helps the Secretariat understand your background and
                      consider your preferences when allotting your desired portfolio.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Terms & Conditions */}
            <div
              data-testid="terms-panel"
              className={`rounded-2xl border bg-white p-6 sm:p-8 shadow-[0_4px_20px_rgba(29,155,216,0.08)] ${
                termsError ? "border-red-300 ring-2 ring-red-100" : "border-[#E5E5E5]"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div>
                  <h3 className="font-display text-2xl sm:text-[1.7rem] font-bold text-[#0B3D66]">Terms &amp; Conditions</h3>
                  <p className="mt-1 text-sm text-[#4A4E69]">Please read these before submitting your registration.</p>
                </div>
                <a
                  data-testid="terms-page-link"
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-[#5E9E22] hover:text-[#4E861C] underline underline-offset-4 whitespace-nowrap"
                >
                  Open full page
                </a>
              </div>
              <div className="mt-4 max-h-72 overflow-y-auto rounded-lg border border-[#E5E5E5] bg-white px-5 py-4">
                <TermsContent compact />
              </div>
            </div>

            {/* Consent */}
            <div
              ref={termsRef}
              key={termsShake ? `terms-${termsShake}` : "terms"}
              className={`flex items-start gap-3 rounded-2xl border px-5 py-4 transition-colors ${
                termsError
                  ? "border-red-300 bg-red-50"
                  : "border-[#CDE3BD] bg-[#EAF5E4]"
              } ${termsError && termsShake ? "terms-shake" : ""}`}
            >
              <Checkbox
                id="terms_accepted"
                data-testid="checkbox-terms"
                checked={termsAccepted}
                onCheckedChange={(v) => {
                  setTermsAccepted(v === true);
                  if (v === true) setTermsError(false);
                }}
                aria-invalid={termsError || undefined}
                aria-describedby={termsError ? "terms-error" : undefined}
                className="terms-check mt-0.5 h-5 w-5 border-[#0B3D66]/30 data-[state=checked]:border-[#5E9E22] data-[state=checked]:bg-[#5E9E22] data-[state=checked]:text-white focus-visible:ring-[#5E9E22]"
              />
              <div className="space-y-1">
                <Label
                  htmlFor="terms_accepted"
                  className="cursor-pointer text-sm font-medium leading-relaxed text-[#0B3D66]"
                >
                  I have read and understood the KVAMUN 2027 Terms &amp; Conditions and agree to them,
                  including the policies on Privacy, Awards &amp; Recognition, Evaluation and Cash Prizes.
                  <span className="text-[#5E9E22] font-semibold"> *</span>
                </Label>
                {termsError && (
                  <p id="terms-error" data-testid="terms-error" className="text-sm text-red-600">
                    You must accept the Terms &amp; Conditions to register.
                  </p>
                )}
              </div>
            </div>

            {/* Fee + submit */}
            <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 sm:px-7 sm:py-6 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4A4E69]">
                    {kva ? "KVA student fee" : `${site.fee_label} fee`}
                  </p>
                  <p data-testid="fee-summary" className="mt-1 font-display text-3xl font-bold text-[#0B3D66]">
                    &#8377;{feeDue}
                    {discount?.valid && (
                      <span className="ml-3 text-lg text-[#4A4E69]/60 line-through">&#8377;{BASE_FEE}</span>
                    )}
                  </p>
                </div>
                <button
                  type="submit"
                  data-testid="registration-submit-btn"
                  disabled={submitting}
                  className="btn-sheen inline-flex items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-10 py-4 text-white font-semibold transition-all duration-300 hover:bg-[#4E861C] hover:scale-105 disabled:opacity-60 disabled:hover:scale-100 focus:outline-none focus:ring-2 focus:ring-[#5E9E22] focus:ring-offset-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
                    </>
                  ) : (
                    "Continue registration"
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-2 text-center">
              <p className="text-xs text-[#4A4E69]">
                After registering you&rsquo;ll get a UPI QR to pay instantly.
              </p>
              <p className="text-sm text-[#4A4E69]">
                Made a mistake or already registered?{" "}
                <a
                  data-testid="change-registration-link"
                  href={site.waLink("Hello! I need to change my KVAMUN 2027 registration. My name is: ")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#5E9E22] hover:text-[#4E861C] underline underline-offset-4"
                >
                  Message us on WhatsApp to change your registration
                </a>
              </p>
            </div>
          </form>
        )}
      </div>
    </section>
  );
};
