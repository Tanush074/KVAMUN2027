import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { LOGO_SRC } from "@/lib/assets";

const links = [
  { href: "#committees", label: "Committees" },
  { href: "#why", label: "Why Attend" },
  { href: "/matrix", label: "Portfolios" },
  { href: "/status", label: "Check Status" },
  { href: "#fees", label: "Fees" },
  { href: "#ambassador", label: "Ambassador" },
  { href: "#faq", label: "FAQ" },
];

export const Navbar = ({ onRegister }) => {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const onHome = location.pathname === "/";

  const isActive = (href) => !href.startsWith("#") && location.pathname === href;
  const isPlainHash = (href) => href.startsWith("#") && onHome;
  const targetFor = (href) => (href.startsWith("#") && !onHome ? `/${href}` : href);

  const logo = (
    <>
      <img
        src={LOGO_SRC}
        alt="KVAMUN crest"
        width="168"
        height="168"
        className="h-11 w-11 rounded-full object-cover ring-2 ring-[#5E9E22]/30"
      />
      <span className="font-display font-bold text-[#0B3D66] text-lg leading-tight whitespace-nowrap">
        KVAMUN <span className="text-[#5E9E22]">2027</span>
      </span>
    </>
  );

  return (
    <header
      data-testid="navbar"
      className="fixed top-0 inset-x-0 z-50 backdrop-blur-xl bg-white/85 border-b border-[#E5E5E5]/60"
    >
      <div className="max-w-7xl mx-auto px-6 md:px-12 h-16 flex items-center justify-between">
        {onHome ? (
          <a href="#home" data-testid="nav-logo" className="flex shrink-0 items-center gap-3">
            {logo}
          </a>
        ) : (
          <Link to="/" data-testid="nav-logo" className="flex shrink-0 items-center gap-3">
            {logo}
          </Link>
        )}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-8">
          {links.map((l) => {
            const active = isActive(l.href);
            const className = `whitespace-nowrap text-[13px] xl:text-sm font-medium transition-colors ${
              active ? "text-[#1D9BD8]" : "text-[#4A4E69] hover:text-[#1D9BD8]"
            }`;
            const props = {
              "data-testid": `nav-link-${l.label.toLowerCase().replace(/\s/g, "-")}`,
              className,
              "aria-current": active ? "page" : undefined,
            };
            return isPlainHash(l.href) ? (
              <a key={l.href} href={l.href} {...props}>
                {l.label}
              </a>
            ) : (
              <Link key={l.href} to={targetFor(l.href)} {...props}>
                {l.label}
              </Link>
            );
          })}
          <button
            data-testid="nav-register-btn"
            onClick={onRegister}
            className="shrink-0 whitespace-nowrap rounded-full bg-[#5E9E22] px-4 xl:px-6 py-2.5 text-[13px] xl:text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] hover:scale-105"
          >
            Register Now
          </button>
        </nav>
        <button
          data-testid="nav-mobile-toggle"
          aria-label="Toggle menu"
          className="lg:hidden text-[#0B3D66]"
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>
      {open && (
        <div className="lg:hidden bg-white border-t border-[#E5E5E5] px-6 py-4 space-y-3">
          {links.map((l) => {
            const active = isActive(l.href);
            const className = `block text-sm font-medium ${active ? "text-[#1D9BD8]" : "text-[#4A4E69]"}`;
            const onClick = () => setOpen(false);
            return isPlainHash(l.href) ? (
              <a key={l.href} href={l.href} onClick={onClick} className={className}>
                {l.label}
              </a>
            ) : (
              <Link
                key={l.href}
                to={targetFor(l.href)}
                onClick={onClick}
                className={className}
                aria-current={active ? "page" : undefined}
              >
                {l.label}
              </Link>
            );
          })}
          <button
            data-testid="nav-mobile-register-btn"
            onClick={() => {
              setOpen(false);
              onRegister?.();
            }}
            className="w-full rounded-full bg-[#5E9E22] px-6 py-2.5 text-sm font-semibold text-white"
          >
            Register Now
          </button>
        </div>
      )}
    </header>
  );
};
