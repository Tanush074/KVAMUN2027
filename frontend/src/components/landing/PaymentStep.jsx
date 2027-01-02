import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  BadgeCheck, CheckCircle2, Clock, Copy, Loader2, Smartphone, Upload, X,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import { QRCodeSVG } from "qrcode.react";
import { API, useSiteConfig } from "@/lib/site";
import { isScreenshotUploadConfigured, uploadPaymentScreenshot } from "@/lib/paymentScreenshot";

const copy = (text, msg) =>
  navigator.clipboard?.writeText(text).then(() => toast.success(msg)).catch(() => toast.error("Copy failed"));

const errorMessage = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0];
    if (typeof first === "string") return first;
    if (first?.msg) return first.msg;
  }
  return fallback;
};

export const PaymentStep = ({ reg, submitLabel = "Submit payment" }) => {
  const info = useSiteConfig();
  const [shot, setShot] = useState("");
  const [shotError, setShotError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(reg.payment_status || "unpaid");

  const amount = Math.round(Number(reg.amount_due ?? reg.fee_due ?? 0));
  const upiLink = info.upi_id
    ? `upi://pay?pa=${encodeURIComponent(info.upi_id)}&pn=${encodeURIComponent(info.upi_payee_name)}` +
      `&am=${amount}&cu=INR&tn=${encodeURIComponent(`KVAMUN2027 ${reg.id}`)}`
    : "";

  const uploadReady = isScreenshotUploadConfigured;

  const chooseScreenshot = async (file) => {
    if (!file) return;
    setProcessing(true);
    setShotError("");
    try {
      const url = await uploadPaymentScreenshot(file, `KVAMUN-${reg.id}-payment-screenshot.jpg`);
      setShot(url);
      toast.success("Screenshot uploaded");
    } catch (err) {
      setShot("");
      const message = err?.message || "Could not upload this screenshot. Please try again.";
      setShotError(message);
      toast.error(message);
    } finally {
      setProcessing(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!shot) return toast.error("Please upload your payment screenshot to continue.");
    setSending(true);
    try {
      await axios.post(`${API}/registrations/${reg.id}/payment`, { screenshot_url: shot });
      setStatus("pending_verification");
    } catch (err) {
      toast.error(errorMessage(err, "Could not submit. Please try again."));
    } finally {
      setSending(false);
    }
  };

  const first = reg.full_name.split(" ")[0];
  const card = "mt-12 rounded-lg bg-white border border-[#5E9E22]/40 p-6 sm:p-10 shadow-[0_12px_30px_rgba(94,158,34,0.15)]";

  if (status === "pending_verification" || status === "verified") {
    return (
      <div data-testid="registration-success" className={`${card} text-center`}>
        {status === "verified" ? (
          <BadgeCheck className="kv-pop mx-auto h-14 w-14 text-[#5E9E22]" />
        ) : (
          <Clock className="mx-auto h-14 w-14 text-[#1D9BD8]" />
        )}
        <h3 className="mt-4 font-display text-2xl font-bold text-[#0B3D66]">
          {status === "verified" ? "Payment verified" : "Payment submitted"}, {first}!
        </h3>
        <p className="mt-3 text-sm sm:text-base text-[#4A4E69] max-w-md mx-auto">
          {status === "verified" ? (
            <>
              Your payment is verified and your allotment confirmation has been sent by email to{" "}
              <strong>{reg.email}</strong>. Track it anytime on the{" "}
              <a href="/status" className="font-semibold text-[#5E9E22] underline underline-offset-4">status page</a>{" "}
              with your Registration ID.
            </>
          ) : (
            <>
              We&rsquo;ll verify your payment within 24 hours and email you at{" "}
              <strong>{reg.email}</strong>. Track it anytime on the{" "}
              <a href="/status" className="font-semibold text-[#5E9E22] underline underline-offset-4">status page</a>{" "}
              with your Registration ID.
            </>
          )}
        </p>
        <RegId id={reg.id} />
      </div>
    );
  }

  return (
    <div data-testid="registration-success" className={card}>
      <div className="text-center">
        <BadgeCheck className="mx-auto h-12 w-12 text-[#5E9E22]" />
        <h3 className="mt-3 font-display text-2xl font-bold text-[#0B3D66]">
          {reg.payment_status === "rejected" ? "Let\u2019s fix your payment" : <>You&rsquo;re registered, {first}!</>}
        </h3>
        <p className="mt-2 text-sm sm:text-base text-[#4A4E69]">
          Committee: <strong>{reg.committee_preference}</strong>
          {reg.waitlist && <> &middot; <span className="text-[#B45309] font-medium">Waitlisted (portfolio already allotted)</span></>}
        </p>
        {reg.payment_status === "rejected" && reg.reject_reason && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 text-left">
            <span className="font-semibold">Note from the team: </span>
            {reg.reject_reason}
          </div>
        )}
      </div>

      <div className="mt-8 grid md:grid-cols-2 gap-8 items-start">
        <div
          data-testid="payment-qr-panel"
          className="scroll-mt-24 rounded-lg bg-[#F4F9F9] border border-[#E5E5E5] p-5 text-center"
        >
          <p className="text-xs uppercase tracking-widest text-[#4A4E69]">Step 1 &middot; Pay</p>
          <p className="font-display text-4xl font-bold text-[#0B3D66] mt-1">&#8377;{amount}</p>
          <p className="text-xs text-[#4A4E69] mt-1">Pay this amount using the QR code or UPI ID below.</p>
          {upiLink && (
            <div className="mx-auto mt-4 w-fit rounded-md bg-white border border-[#E5E5E5] p-2" aria-label="UPI QR code">
              <QRCodeSVG value={upiLink} size={200} marginSize={1} />
            </div>
          )}
          {upiLink && (
            <a href={upiLink} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#1D9BD8] px-6 py-3 text-white font-semibold hover:bg-[#1283BC] transition-colors md:hidden">
              <Smartphone className="h-4 w-4" /> Pay with UPI app
            </a>
          )}
          {info.upi_id && (
            <button type="button" onClick={() => copy(info.upi_id, "UPI ID copied")}
                    className="mt-3 inline-flex items-center gap-2 text-sm text-[#0B3D66] hover:text-[#5E9E22]">
              <Copy className="h-3.5 w-3.5" /> {info.upi_id}
            </button>
          )}
          <RegId id={reg.id} />
        </div>

        <form onSubmit={submit} className="space-y-4">
          <p className="text-xs uppercase tracking-widest text-[#4A4E69]">Step 2 &middot; Upload payment proof</p>
          <div className="space-y-2">
            <Label htmlFor="payment-screenshot" className="text-[#0B3D66]">
              Payment screenshot <span className="text-red-600">*</span>
            </Label>
            <p className="text-xs text-[#4A4E69]">
              Upload a clear screenshot of the successful UPI payment showing the amount and transaction details.
            </p>
            {!uploadReady && (
              <p role="alert" data-testid="payment-screenshot-config-error" className="text-xs text-red-600">
                Payment screenshot upload is temporarily unavailable. Please contact support.
              </p>
            )}
            {shot ? (
              <div className="rounded-lg border border-[#5E9E22]/40 bg-[#F4F9F9] p-3">
                <img
                  src={shot}
                  alt="Payment screenshot preview"
                  data-testid="payment-screenshot-preview"
                  className="mx-auto max-h-56 rounded-md border border-[#E5E5E5] bg-white object-contain"
                />
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F7014]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Screenshot uploaded
                  </span>
                  <label className={`inline-flex items-center gap-1 rounded-full border border-[#1D9BD8]/40 bg-white px-3 py-1.5 text-xs font-medium text-[#0B6FA4] hover:bg-[#1D9BD8]/10 ${
                    processing || !uploadReady ? "cursor-not-allowed opacity-60" : "cursor-pointer"
                  }`}>
                    {processing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Change
                    <input
                      id="payment-screenshot"
                      data-testid="payment-screenshot-input"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={processing || !uploadReady}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        chooseScreenshot(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => { setShot(""); setShotError(""); }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-3 py-1.5 text-xs font-medium text-[#4A4E69] hover:bg-[#F4F9F9]"
                  >
                    <X className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            ) : (
              <label
                htmlFor="payment-screenshot"
                className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
                  processing
                    ? "cursor-wait border-[#1D9BD8]/30 bg-[#F4F9F9] opacity-70"
                    : !uploadReady
                      ? "cursor-not-allowed border-[#E5E5E5] bg-[#F4F9F9] opacity-70"
                      : "cursor-pointer border-[#1D9BD8]/50 hover:bg-[#F4F9F9]"
                }`}
              >
                {processing ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#1D9BD8]" />
                ) : (
                  <Upload className="h-5 w-5 text-[#1D9BD8]" />
                )}
                <span className="text-sm font-medium text-[#0B3D66]">
                  {processing
                    ? "Uploading screenshot..."
                    : uploadReady
                      ? "Upload payment screenshot (required)"
                      : "Payment screenshot upload unavailable"}
                </span>
                <span className="text-xs text-[#4A4E69]">JPG, PNG or WebP &middot; max 10 MB</span>
                <input
                  id="payment-screenshot"
                  data-testid="payment-screenshot-input"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={processing || !uploadReady}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    chooseScreenshot(file);
                  }}
                />
              </label>
            )}
            {shotError && (
              <p role="alert" data-testid="payment-screenshot-error" className="text-xs text-red-600">
                {shotError}
              </p>
            )}
          </div>
          <button type="submit" disabled={sending || processing || !shot}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-8 py-3 text-white font-semibold hover:bg-[#4E861C] transition-colors disabled:opacity-50">
            {sending ? <><Loader2 className="h-4 w-4 animate-spin" /> Submitting...</> : submitLabel}
          </button>
          <p className="text-xs text-[#4A4E69]">
            Paid but stuck? <a className="font-semibold text-[#5E9E22] underline underline-offset-4" target="_blank" rel="noopener noreferrer"
              href={info.waLink(`Hello! I registered for KVAMUN 2027. My ID: ${reg.id}`)}>WhatsApp us</a>.
            You can also pay later from the <a href="/status" className="font-semibold text-[#5E9E22] underline underline-offset-4">status page</a>.
          </p>
        </form>
      </div>
    </div>
  );
};

const RegId = ({ id }) => (
  <button type="button" onClick={() => copy(id, "Registration ID copied")}
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#F4F9F9] border border-[#E5E5E5] px-3 py-1.5 text-xs text-[#4A4E69] hover:border-[#5E9E22]">
    <span>Registration ID:</span> <code className="text-[#0B3D66]">{id}</code> <Copy className="h-3 w-3" />
  </button>
);
