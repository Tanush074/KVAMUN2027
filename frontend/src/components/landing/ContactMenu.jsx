import { MessageCircle, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CONTACTS, waLink } from "./contacts";

// variant: "hero" (outline on dark) | "float" (round floating button)
export const ContactMenu = ({ variant = "hero", text }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      {variant === "float" ? (
        <button
          data-testid="whatsapp-float-btn"
          aria-label="Chat on WhatsApp"
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#5E9E22] text-white shadow-[0_12px_30px_rgba(94,158,34,0.4)] transition-all duration-300 hover:bg-[#4E861C] hover:scale-110"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      ) : (
        <button
          data-testid="hero-whatsapp-btn"
          className="inline-flex items-center gap-2 rounded-full border border-white/40 px-8 py-4 text-white font-semibold transition-all duration-300 hover:bg-white/10 hover:scale-105"
        >
          <MessageCircle className="h-4 w-4" /> WhatsApp Us <ChevronDown className="h-4 w-4 opacity-70" />
        </button>
      )}
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align={variant === "float" ? "end" : "start"}
      side={variant === "float" ? "top" : "bottom"}
      className="w-72 bg-white"
      data-testid="contact-menu"
    >
      {CONTACTS.map((c, i) =>
        c.active ? (
          <DropdownMenuItem key={i} asChild className="cursor-pointer">
            <a
              data-testid={`contact-option-${i}`}
              href={waLink(c.wa, text)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-start gap-0.5 py-3"
            >
              <span className="text-sm font-semibold text-[#0B3D66]">{c.name}</span>
              <span className="text-xs text-[#4A4E69]">
                {c.label !== c.name ? `${c.label} • ` : ""}{c.phone}
              </span>
            </a>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem key={i} disabled className="flex flex-col items-start gap-0.5 py-3 opacity-60">
            <span className="text-sm font-semibold text-[#0B3D66]" data-testid={`contact-option-${i}`}>
              {c.label}
            </span>
            <span className="text-xs text-[#4A4E69]">{c.name}</span>
          </DropdownMenuItem>        )
      )}
    </DropdownMenuContent>
  </DropdownMenu>
);
