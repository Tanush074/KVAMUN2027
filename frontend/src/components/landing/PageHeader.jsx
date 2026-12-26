// Shared compact banner for public sub-pages, matching the main site palette.
export const PageHeader = ({ eyebrow, title, subtitle, children }) => (
  <section className="bg-gradient-to-r from-[#0B3D66] to-[#1D9BD8] text-white">
    <div className="max-w-7xl mx-auto px-6 md:px-12 py-9 md:py-11">
      <p className="text-xs sm:text-sm font-semibold uppercase tracking-[0.3em] text-[#A9E2F5]">
        {eyebrow}
      </p>
      <span className="mt-3 block h-0.5 w-10 rounded-full bg-gradient-to-r from-[#A9E2F5] to-[#5E9E22]" />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-sm sm:text-base text-white/80">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  </section>
);
