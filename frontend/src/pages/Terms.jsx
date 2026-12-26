import { useSiteConfig } from "@/lib/site";
import { Footer } from "@/components/landing/Footer";
import { PageHeader } from "@/components/landing/PageHeader";
import { TermsContent } from "@/components/landing/TermsContent";
import { WhatsAppFloat } from "@/components/landing/WhatsAppFloat";

export default function Terms() {
  const site = useSiteConfig();
  return (
    <div className="App font-body bg-[#F4F9F9] min-h-screen flex flex-col pt-16">
      <PageHeader
        eyebrow="Policies"
        title="Terms & Conditions"
        subtitle="These terms apply to every registration for and participation in KVAMUN 2027. By registering, delegates and their parents or legal guardians confirm that they have read, understood and agreed to the following."
      />

      <main className="flex-1 w-full max-w-4xl mx-auto px-6 md:px-12 py-12 md:py-16">
        <div className="rounded-lg bg-white border border-[#E5E5E5] p-8 sm:p-10 shadow-[0_4px_20px_rgba(29,155,216,0.08)]">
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
