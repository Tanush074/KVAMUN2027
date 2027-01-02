import { useState, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import { Search, Clock, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Footer } from "@/components/landing/Footer";
import { PageHeader } from "@/components/landing/PageHeader";
import { PaymentStep } from "@/components/landing/PaymentStep";
import { WhatsAppFloat } from "@/components/landing/WhatsAppFloat";
import { API, useSiteConfig } from "@/lib/site";


const STATUS_CONFIG = {
  unpaid: {
    label: "Unpaid",
    icon: XCircle,
    tone: "text-[#4A4E69] border-[#E5E5E5] bg-[#F4F9F9]",
  },
  pending_verification: {
    label: "Pending verification",
    icon: Clock,
    tone: "text-[#92400E] border-[#B45309]/30 bg-[#B45309]/10",
  },
  verified: {
    label: "Verified",
    icon: CheckCircle2,
    tone: "text-[#3F7014] border-[#5E9E22]/30 bg-[#5E9E22]/10",
  },
  rejected: {
    label: "Rejected",
    icon: AlertTriangle,
    tone: "text-red-600 border-red-100 bg-red-50",
  },
};

export default function Status() {
  const site = useSiteConfig();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [registrationId, setRegistrationId] = useState(() => searchParams.get("id") || "");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const lookup = useCallback(async () => {
    if (!email.trim() || !registrationId.trim()) {
      setError("Please enter both email and registration ID.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { data } = await axios.post(`${API}/status/lookup`, {
        email: email.trim(),
        registration_id: registrationId.trim(),
      });
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err?.response?.data?.detail || "Lookup failed. Please check your details and try again.");
    } finally {
      setLoading(false);
    }
  }, [email, registrationId]);

  const onFormSubmit = (event) => {
    event.preventDefault();
    lookup();
  };

  if (!result) {
    return (
      <div className="App font-body flex min-h-screen flex-col bg-[#F4F9F9] pt-16">
        <PageHeader
          eyebrow="Registration"
          title="Check Registration Status"
          subtitle="Enter your email and registration ID to view your payment and allotment status."
        />
        <main className="flex flex-1 items-center justify-center px-6 py-12 sm:py-16">
          <div className="w-full max-w-md mx-auto">
            <Card className="border-[#E5E5E5] shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
              <CardHeader>
                <CardTitle className="text-center font-display text-2xl font-bold text-[#0B3D66]">
                  Find your registration
                </CardTitle>
                <CardDescription className="text-center text-[#4A4E69]">
                  Enter the email you registered with and your registration ID.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={onFormSubmit} className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="status-email">Email address</Label>
                    <Input
                      id="status-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@school.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="status-reg-id">Registration ID</Label>
                    <Input
                      id="status-reg-id"
                      placeholder="e.g. KV27-8F3K9Q"
                      value={registrationId}
                      onChange={(e) => setRegistrationId(e.target.value)}
                      className="h-11 bg-white border-[#E5E5E5] text-[#0B3D66]"
                    />
                  </div>
                  {error && (
                    <div role="alert" className="rounded-md bg-red-50 border border-red-200 p-4 text-sm text-red-600">
                      {error}
                    </div>
                  )}
                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-[#1D9BD8] text-white font-semibold hover:bg-[#1283BC] disabled:opacity-60"
                  >
                    {loading ? <Search className="h-4 w-4 animate-spin mr-2" /> : <Search className="h-4 w-4 mr-2" />}
                    {loading ? "Looking up..." : "Lookup status"}
                  </Button>
                </form>
              </CardContent>
            </Card>
            <p className="mt-6 text-center text-xs text-[#4A4E69]">
              Don't have your registration ID? Check your email or WhatsApp us.
            </p>
          </div>
        </main>
        <Footer />
        <WhatsAppFloat />
      </div>
    );
  }

  const status = result.payment_status || "unpaid";
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.unpaid;
  const IconComponent = config.icon;
  const fullyRegistered = Boolean(result.fully_registered);
  const allotted = Boolean(result.allotment_status === "allotted");
  const fee = result.amount_due ?? result.fee_due;
  const paymentMeta = [
    result.utr ? { label: "UTR / Transaction ID", value: result.utr, mono: true } : null,
    result.payment_submitted_at
      ? { label: "Submitted at", value: formatDate(result.payment_submitted_at) }
      : null,
    result.verified_at ? { label: "Verified at", value: formatDate(result.verified_at) } : null,
  ].filter(Boolean);

  return (
    <div className="App font-body flex min-h-screen flex-col bg-[#F4F9F9] pt-16">
      <PageHeader
        eyebrow="Registration"
        title="Check Registration Status"
        subtitle="View your registration, payment and allotment details."
      />
      <main className="flex-1 px-6 py-8 sm:py-10">
        <div className="max-w-3xl mx-auto">
        <Card className="overflow-hidden kv-fade-up">
          <div className="bg-gradient-to-r from-[#0B3D66] to-[#1D9BD8] px-6 py-6 text-white sm:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#A9E2F5]">
                  Registration status
                </p>
                <h1 className="mt-1 truncate font-display text-2xl font-bold sm:text-3xl">
                  {result.full_name || "Delegate"}
                </h1>
                <p className="mt-1 truncate text-sm text-[#D6F0FA]">{result.email}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ring-white/30">
                <IconComponent className="h-3.5 w-3.5" />
                {config.label}
              </span>
            </div>
          </div>

          <CardContent className="space-y-6 px-6 py-6 sm:px-8">
            <section>
              <SectionTitle>Registration details</SectionTitle>
              <div className="mt-3 grid gap-3">
                <InfoTile label="Registration ID" value={result.registration_id} mono />
                <div className="grid gap-3 sm:grid-cols-3">
                  <InfoTile label="Committee preference" value={result.committee_preference} />
                  <InfoTile label="Portfolio preference" value={result.portfolio_preference} />
                  <InfoTile label="Fee due" value={formatFee(fee)} />
                </div>
              </div>
            </section>

            <Separator />

            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionTitle>Payment</SectionTitle>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${config.tone}`}>
                  <IconComponent className="h-3.5 w-3.5" />
                  {config.label}
                </span>
              </div>

              {result.reject_reason && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-red-600">
                    Rejection note
                  </p>
                  <p className="mt-1 text-sm text-red-700">{result.reject_reason}</p>
                </div>
              )}

              {result.payment_status === "unpaid" && !result.payment_screenshot_url && (
                <p className="mt-3 text-sm leading-relaxed text-[#4A4E69]">
                  No payment submitted yet. Use the payment form below to pay and upload your payment screenshot.
                </p>
              )}

              {result.payment_status === "pending_verification" && (
                <p className="mt-3 text-sm leading-relaxed text-[#4A4E69]">
                  We&rsquo;re reviewing your payment. This usually takes up to 24 hours.
                </p>
              )}

              {result.payment_status === "verified" && !allotted && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#B45309]/30 bg-[#B45309]/10 p-4">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#92400E]" />
                  <p className="text-sm font-medium text-[#92400E]">
                    Payment verified. Portfolio allotment is coming soon.
                  </p>
                </div>
              )}

              <div className={`mt-3 grid gap-3 ${paymentMeta.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                {paymentMeta.map((item) => (
                  <InfoTile key={item.label} {...item} />
                ))}
              </div>
            </section>

            {fullyRegistered && (
              <section className="rounded-xl border border-[#5E9E22]/30 bg-[#5E9E22]/10 p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#5E9E22]" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#3F7014]">
                      You&rsquo;re confirmed
                    </h2>
                    <p className="mt-1 text-sm text-[#4A4E69]">
                      Your payment is verified and your portfolio is allotted. A confirmation email was sent to{" "}
                      <strong className="text-[#0B3D66]">{result.email}</strong>.
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <InfoTile label="Allotted committee" value={result.allotted_committee} light />
                  <InfoTile label="Allotted portfolio" value={result.allotted_portfolio} light />
                </div>
              </section>
            )}
          </CardContent>

          <CardFooter className="border-t border-[#E5E5E5] px-6 py-4 sm:px-8">
            <p className="text-xs text-[#4A4E69]">
              Need help? WhatsApp us or email{" "}
              <a href={`mailto:${site.contact_email}`} className="font-medium text-[#1D9BD8] hover:underline">
                {site.contact_email}
              </a>
              .
            </p>
          </CardFooter>
        </Card>

        {(result.payment_status === "rejected" || result.payment_status === "unpaid") && (
          <PaymentStep
            key={result.registration_id}
            reg={{
              id: result.registration_id,
              full_name: result.full_name,
              email: result.email,
              fee_due: result.fee_due,
              amount_due: result.amount_due,
              committee_preference: result.committee_preference,
              payment_status: result.payment_status,
              reject_reason: result.reject_reason,
            }}
          />
        )}
        </div>
      </main>
      <Footer />
      <WhatsAppFloat />
    </div>
  );
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "\u2014"
    : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function formatFee(value) {
  if (value === null || value === undefined || value === "") return "\u2014";
  const amount = Number(value);
  return Number.isNaN(amount) ? `\u20b9${value}` : `\u20b9${amount.toLocaleString("en-IN")}`;
}

function SectionTitle({ children }) {
  return (
    <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#4A4E69]">
      {children}
    </h2>
  );
}

function InfoTile({ label, value, mono = false, light = false }) {
  return (
    <div className={`rounded-lg border border-[#E5E5E5] p-4 ${light ? "bg-white" : "bg-[#F4F9F9]"}`}>
      <p className="text-[11px] font-semibold uppercase tracking-widest text-[#4A4E69]">{label}</p>
      <p className={`mt-1 break-words text-[#0B3D66] ${mono ? "font-mono text-sm" : "font-medium"}`}>
        {value || "\u2014"}
      </p>
    </div>
  );
}

function Label({ htmlFor, children }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium text-[#0B3D66]">
      {children}
    </label>
  );
}
