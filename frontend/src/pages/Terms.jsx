import { useSiteConfig } from "@/lib/site";
import { ArrowLeft } from "lucide-react";
import { TermsContent } from "@/components/landing/TermsContent";
import { Footer } from "@/components/landing/Footer";
import { WhatsAppFloat } from "@/components/landing/WhatsAppFloat";

export default function Terms() {
  const site = useSiteConfig();
  return (
    <div className="App font-body bg-[#F4F9F9] min-h-screen">
      <header className="bg-white border-b border-[#E5E5E5] py-4 px-6 md:px-12">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-6">
          <a href="/" data-testid="terms-back-home" className="font-display font-bold text-[#0B3D66] text-lg">
            KVAMUN <span className="text-[#5E9E22]">2027</span>
          </a>
          <a
            href="/#register"
            data-testid="terms-register-link"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#1D9BD8] hover:text-[#1283BC] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Back to registration
          </a>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 md:px-12 py-16 md:py-24">
        <p className="text-sm tracking-[0.3em] uppercase text-[#5E9E22] font-semibold mb-4">
          Policies
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B3D66] tracking-tight">
          Terms &amp; Conditions
        </h1>
        <p className="mt-4 text-[#4A4E69] leading-relaxed">
          These terms apply to every registration for and participation in KVAMUN 2027. By
          registering, delegates and their parents or legal guardians confirm that they have read,
          understood and agreed to the following.
        </p>

        <div className="mt-10 rounded-lg bg-white border border-[#E5E5E5] p-8 sm:p-10 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
          <TermsContent />
        </div>

        <p className="mt-8 text-sm text-[#4A4E69]">
          Questions about these terms?{" "}
          <a
            href={site.waLink("Hello! I have a question about the KVAMUN 2027 Terms & Conditions.")}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="terms-whatsapp-link"
            className="font-semibold text-[#5E9E22] hover:text-[#4E861C] underline underline-offset-4"
          >
            Message us on WhatsApp
          </a>{" "}
          or email{" "}
          <a
            href={`mailto:${site.contact_email}`}
            className="font-semibold text-[#1D9BD8] hover:text-[#1283BC] underline underline-offset-4"
          >
            {site.contact_email}
          </a>
          .
        </p>
      </main>

      <Footer />
      <WhatsAppFloat />
    </div>
  );
}
