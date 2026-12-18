import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useSiteConfig } from "@/lib/site";
import { Reveal } from "@/components/landing/Reveal";

const buildFaqs = (site) => [
  {
    q: "Who can participate?",
    a: "Students from Class 6th through college are welcome. Whether it is your first MUN or your fifteenth, there is a committee for you \u2014 and first-timers get preparatory mock sessions. New to MUN? Use the guide link on the home page to learn the rules and procedure.",
  },
  {
    q: "When and where is the conference?",
    a: `${site.event_dates} at ${site.event_venue}, Chhattisgarh.`,
  },
  {
    q: "What is the registration fee?",
    a: `The ${site.fee_label.toLowerCase()} delegate fee is \u20b9${site.base_fee}. If your school or college has shared an institutional code with you, enter it in the registration form for an instant discount.`,
  },
  {
    q: "How do I pay?",
    a: "Submit the registration form and you will see a UPI QR code with the exact amount to pay. After paying, enter the 12-digit UTR (transaction ID) from your UPI app. Our team verifies it within 24 hours and emails you.",
  },
  {
    q: "What is the CCC committee?",
    a: "The Continuous Crisis Committee agenda is classified \u2014 details are revealed only to registered delegates. Expect fast-moving crises and high stakes.",
  },
  {
    q: "Will I get a certificate?",
    a: "Yes \u2014 every delegate receives an official certificate of merit, and outstanding delegates across committees win cash prizes.",
  },
  {
    q: "How do I contact the team?",
    a: `WhatsApp us on ${site.phoneDisplay} or email your enquiry to ${site.contact_email} \u2014 we reply within a day.`,
  },
];

export const FAQ = () => {
  const faqs = buildFaqs(useSiteConfig());
  return (
  <section id="faq" data-testid="faq-section" className="py-20 md:py-32 bg-white">
    <div className="max-w-3xl mx-auto px-6 md:px-12">
      <Reveal>
        <p className="eyebrow text-sm tracking-[0.3em] uppercase text-[#5E9E22] font-semibold mb-4">FAQ</p>
        <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B3D66] tracking-tight">
          Before you raise a placard
        </h2>
      </Reveal>
      <Reveal delay={100}>
      <Accordion type="single" collapsible className="mt-10" data-testid="faq-accordion">
        {faqs.map((f, i) => (
          <AccordionItem key={i} value={`item-${i}`} className="border-[#E5E5E5]">
            <AccordionTrigger
              data-testid={`faq-question-${i}`}
              className="text-left font-display text-lg font-semibold text-[#0B3D66] hover:text-[#1D9BD8] hover:no-underline"
            >
              {f.q}
            </AccordionTrigger>
            <AccordionContent className="text-[#4A4E69] leading-relaxed">
              {f.a}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      </Reveal>
    </div>
  </section>
);
};
