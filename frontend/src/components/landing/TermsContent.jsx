export const TERMS_SECTIONS = [
  {
    title: "Registration & Payment",
    body:
      "Registration is subject to the successful submission of accurate details and payment of the applicable delegate fee. Incorrect or misleading information may result in cancellation of registration.",
  },
  {
    title: "Awards & Recognition",
    body:
      "All awards, rankings and recognitions are determined solely by the respective Executive Board (EB) on the basis of its evaluation and discretion. The decisions of the EB shall be final and binding. No requests, claims or disputes regarding award allocation, rankings or evaluation outcomes shall be entertained by the organisers.",
  },
  {
    title: "Code of Conduct",
    body:
      "Delegates are expected to maintain discipline, respect, professionalism and appropriate conduct throughout the conference. Misconduct, harassment, intimidation, disruption or violation of conference rules may result in disciplinary action, including removal from the event.",
  },
  {
    title: "Photography & Media",
    body:
      "The organisers may photograph or record conference activities for documentation and promotional purposes, subject to applicable consent requirements. Parent/guardian consent will be obtained wherever required for minors.",
  },
  {
    title: "Privacy & Personal Information",
    body:
      "Information collected through this form will be handled in accordance with the KVAMUN 2027 Team and used for registration, communication, event administration, certificates and related purposes.",
  },
  {
    title: "Minors",
    body:
      "Delegates below 18 years of age must have the consent of their parent or legal guardian. The parent/guardian is responsible for reviewing the applicable event guidelines and providing accurate consent.",
  },
  {
    title: "Conditions of Allotment",
    body:
      "Any requests for changes to portfolios might be entertained, subject to the Delegate Affairs Team. However, any changes for the committees will not be entertained.",
  },
  {
    title: "Authorised Identification",
    body:
      "Delegates are requested to bring authorised identification, whether governmental or institutional, to the conference on both days.",
  },
  {
    title: "Acceptance of Policies",
    body:
      "By registering, delegates confirm that they have read, understood and agreed to the applicable KVAMUN 2027 Terms of Use, Privacy Policy, Awards, Recognition, Evaluation & Cash Prize Policy, and event-specific rules and guidelines.",
  },
];

export const TermsContent = ({ compact = false }) => (
  <div className={compact ? "space-y-4" : "space-y-7"}>
    {TERMS_SECTIONS.map((section, i) => (
      <section key={section.title}>
        <h3
          className={
            compact
              ? "font-display text-sm font-semibold text-[#0B3D66]"
              : "font-display text-lg font-semibold text-[#0B3D66]"
          }
        >
          {i + 1}. {section.title}
        </h3>
        <p className={`mt-1 text-[#4A4E69] ${compact ? "text-sm leading-relaxed" : "text-base leading-relaxed"}`}>
          {section.body}
        </p>
      </section>
    ))}
  </div>
);
