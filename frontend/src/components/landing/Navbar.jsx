import { useState } from "react";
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
  return (
    <header
      data-testid="navbar"
      className="fixed top-0 inset-x-0 z-50 backdrop-blur-xl bg-white/85 border-b border-[#E5E5E5]/60"
    >
      <div className="max-w-7xl mx-auto px-6 md:px-12 h-16 flex items-center justify-between">
        <a href="#home" data-testid="nav-logo" className="flex items-center gap-3">
          <img
            src={LOGO_SRC}
            alt="KVAMUN crest"
            className="h-11 w-11 rounded-full object-cover ring-2 ring-[#5E9E22]/30"
          />
          <span className="font-display font-bold text-[#0B3D66] text-lg leading-tight">
            KVAMUN <span className="text-[#5E9E22]">2027</span>
          </span>
        </a>
        <nav className="hidden md:flex items-center gap-8">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              data-testid={`nav-link-${l.label.toLowerCase().replace(/\s/g, "-")}`}
              className="text-sm font-medium text-[#4A4E69] hover:text-[#1D9BD8] transition-colors"
            >
              {l.label}
            </a>
          ))}
          <button
            data-testid="nav-register-btn"
            onClick={onRegister}
            className="rounded-full bg-[#5E9E22] px-6 py-2.5 text-sm font-semibold text-white transition-all duration-300 hover:bg-[#4E861C] hover:scale-105"
          >
            Register Now
          </button>
        </nav>
        <button
          data-testid="nav-mobile-toggle"
          aria-label="Toggle menu"
          className="md:hidden text-[#0B3D66]"
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>
      {open && (
        <div className="md:hidden bg-white border-t border-[#E5E5E5] px-6 py-4 space-y-3">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="block text-sm font-medium text-[#4A4E69]"
            >
              {l.label}
            </a>
          ))}
          <button
            data-testid="nav-mobile-register-btn"
            onClick={() => {
              setOpen(false);
              onRegister();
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
