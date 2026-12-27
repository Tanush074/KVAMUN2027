import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { BadgeCheck, Clock, Copy, Loader2, Smartphone, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QRCodeSVG } from "qrcode.react";
import { API, useSiteConfig } from "@/lib/site";

const CLOUD = process.env.REACT_APP_CLOUDINARY_CLOUD_NAME;
const PRESET = process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET;

const copy = (text, msg) =>
  navigator.clipboard?.writeText(text).then(() => toast.success(msg)).catch(() => toast.error("Copy failed"));

export const PaymentStep = ({ reg, autoFocusPayment = false }) => {
  const info = useSiteConfig();
  const [utr, setUtr] = useState("");
  const [shot, setShot] = useState("");
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(reg.payment_status || "unpaid");
  const qrRef = useRef(null);

  // Right after registration, bring the QR/payment panel into view so it is the
  // first thing the delegate sees without having to scroll back up.
  useEffect(() => {
    if (!autoFocusPayment || status !== "unpaid") return undefined;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => {
      qrRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [autoFocusPayment, status]);

  const amount = Math.round(Number(reg.amount_due ?? reg.fee_due ?? 0));
  const upiLink = info.upi_id
    ? `upi://pay?pa=${encodeURIComponent(info.upi_id)}&pn=${encodeURIComponent(info.upi_payee_name)}` +
      `&am=${amount}&cu=INR&tn=${encodeURIComponent(`KVAMUN2027 ${reg.id}`)}`
    : "";

  const upload = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image");
    if (file.size > 2 * 1024 * 1024) return toast.error("Image must be under 2 MB");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("upload_preset", PRESET);
      const { data } = await axios.post(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, fd);
      setShot(data.secure_url);
      toast.success("Screenshot attached");
    } catch {
      toast.error("Upload failed - you can still submit the UTR");
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!/^\d{12}$/.test(utr)) return toast.error("UTR must be exactly 12 digits");
    setSending(true);
    try {
      await axios.post(`${API}/registrations/${reg.id}/payment`, { utr, screenshot_url: shot || null });
      setStatus("pending_verification");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Could not submit. Please try again.");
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
          {reg.waitlist && <> &middot; <span className="text-[#B45309] font-medium">Waitlisted (portfolio already requested)</span></>}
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
          ref={qrRef}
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
          <p className="text-xs uppercase tracking-widest text-[#4A4E69]">Step 2 &middot; Confirm payment</p>
          <div className="space-y-2">
            <Label htmlFor="utr" className="text-[#0B3D66]">UTR / Transaction ID (12 digits)</Label>
            <Input id="utr" inputMode="numeric" maxLength={12} placeholder="123456789012" value={utr}
                   onChange={(e) => setUtr(e.target.value.replace(/\D/g, ""))}
                   className="bg-white border-[#E5E5E5] text-[#0B3D66] h-12 focus-visible:ring-[#5E9E22]" />
          </div>
          {CLOUD && PRESET && (
            <label className="flex items-center gap-2 cursor-pointer rounded-md border border-dashed border-[#1D9BD8]/50 px-4 py-3 text-sm text-[#0B3D66] hover:bg-[#F4F9F9]">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {shot ? "Screenshot attached \u2713" : "Attach payment screenshot (optional)"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
            </label>
          )}
          <button type="submit" disabled={sending || utr.length !== 12}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#5E9E22] px-8 py-3 text-white font-semibold hover:bg-[#4E861C] transition-colors disabled:opacity-50">
            {sending ? <><Loader2 className="h-4 w-4 animate-spin" /> Submitting...</> : "Submit payment"}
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
