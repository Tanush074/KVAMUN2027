import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { ChevronLeft, ChevronRight, RefreshCw, Search } from "lucide-react";
import { Footer } from "@/components/landing/Footer";
import { PageHeader } from "@/components/landing/PageHeader";
import { WhatsAppFloat } from "@/components/landing/WhatsAppFloat";
import { API } from "@/lib/site";

const REFRESH_MS = 30000;

// Normalises the two item shapes the API returns into one status object.
function statusOf(item) {
  if (item.status === "inactive") return { key: "reserved", text: "Reserved" };
  if (item.slots > 1) {
    if (item.remaining <= 0) return { key: "allotted", text: "Allotted" };
    if (item.status === "reserved") return { key: "reserved", text: "Reserved" };
    return { key: "available", text: `${item.remaining} of ${item.slots} left` };
  }
  if (item.taken) return { key: "allotted", text: "Allotted" };
  if (item.status === "reserved") return { key: "reserved", text: "Reserved" };
  return { key: "available", text: "Available" };
}

const STYLE = {
  available: { bar: "bg-[#5E9E22]", pill: "bg-[#5E9E22]/10 text-[#3F7014]" },
  allotted: { bar: "bg-[#E5E5E5]", pill: "bg-[#E5E5E5] text-[#4A4E69]" },
  reserved: { bar: "bg-[#B45309]", pill: "bg-[#B45309]/10 text-[#92400E]" },
};

export default function Matrix() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [updated, setUpdated] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [active, setActive] = useState(null);
  const [query, setQuery] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const tabsRef = useRef(null);
  const [tabsScroll, setTabsScroll] = useState({ left: false, right: false, overflowing: false });

  const updateTabsScroll = useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const next = {
      left: el.scrollLeft > 2,
      right: maxScroll > 2 && el.scrollLeft < maxScroll - 2,
      overflowing: maxScroll > 2,
    };
    setTabsScroll((prev) =>
      prev.left === next.left && prev.right === next.right && prev.overflowing === next.overflowing
        ? prev
        : next
    );
  }, []);

  const scrollTabs = (direction) => {
    const el = tabsRef.current;
    if (!el) return;
    const amount = Math.max(240, Math.round(el.clientWidth * 0.65));
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * amount, behavior: reduced ? "auto" : "smooth" });
  };

  // Let a normal mouse wheel / trackpad scroll the committee pills sideways.
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return undefined;
    updateTabsScroll();

    const onWheel = (event) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? el.clientWidth : 1;
      const delta = raw * unit;
      if (!delta) return;
      const atStart = el.scrollLeft <= 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) return;
      event.preventDefault();
      el.scrollLeft += delta;
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateTabsScroll) : null;
    observer?.observe(el);
    window.addEventListener("resize", updateTabsScroll);
    const timer = window.setTimeout(updateTabsScroll, 250);
    return () => {
      el.removeEventListener("wheel", onWheel);
      observer?.disconnect();
      window.removeEventListener("resize", updateTabsScroll);
      window.clearTimeout(timer);
    };
  }, [data, updateTabsScroll]);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data: d } = await axios.get(`${API}/portfolio-matrix`);
      setData(d.committees || []);
      setUpdated(new Date());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Load once, then poll every 30s while the tab is visible.
  useEffect(() => {
    load();
    const tick = () => { if (!document.hidden) load(); };
    const id = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  useEffect(() => {
    if (data?.length && !data.some((c) => c.name === active)) setActive(data[0].name);
  }, [data, active]);

  const counts = useMemo(() => {
    const out = {};
    (data || []).forEach((c) => {
      let open = 0, total = 0;
      c.groups.forEach((g) => g.items.forEach((i) => { total += 1; if (statusOf(i).key !== "allotted") open += 1; }));
      out[c.name] = { open, total };
    });
    return out;
  }, [data]);

  const groups = useMemo(() => {
    const committee = (data || []).find((c) => c.name === active);
    if (!committee) return [];
    const q = query.trim().toLowerCase();
    return committee.groups
      .map((g) => ({
        name: g.group,
        items: g.items.filter((i) => {
          if (q && !i.name.toLowerCase().includes(q)) return false;
          return !(onlyOpen && statusOf(i).key === "allotted");
        }),
      }))
      .filter((g) => g.items.length);
  }, [data, active, query, onlyOpen]);

  return (
    <div className="min-h-screen bg-[#F4F9F9] font-body flex flex-col pt-16">
      <PageHeader
        eyebrow="Live availability"
        title="Portfolio Matrix"
        subtitle={"See what\u2019s open across committees in real time."}
      >
        <button
          onClick={load}
          disabled={refreshing}
          aria-label="Refresh"
          className="inline-flex items-center gap-2 rounded-full bg-white/15 hover:bg-white/25 px-4 py-2 text-xs transition-colors"
        >
          <span className="h-2 w-2 rounded-full bg-[#9BE15D] animate-pulse" />
          {updated ? `Live \u00b7 ${updated.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : "Loading"}
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
        </button>
      </PageHeader>

      {/* Sticky controls */}
      <div className="sticky top-16 z-40 bg-[#F4F9F9]/95 backdrop-blur border-b border-[#E5E5E5]">
        <div className="max-w-7xl mx-auto px-6 md:px-12 py-3 space-y-3">
          <div className="flex items-center gap-2">
            {tabsScroll.overflowing && (
              <button
                type="button"
                onClick={() => scrollTabs(-1)}
                disabled={!tabsScroll.left}
                aria-label="Scroll committees left"
                data-testid="committee-tabs-left"
                className="hidden md:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5E5E5] bg-white text-[#0B3D66] transition-colors hover:border-[#1D9BD8] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <div
              ref={tabsRef}
              onScroll={updateTabsScroll}
              data-testid="committee-tabs"
              className="matrix-tabs-scroll flex min-w-0 flex-1 gap-2 overflow-x-auto pb-2 -mx-1 px-1"
            >
              {(data || []).map((c) => (
                <button
                  key={c.name}
                  onClick={() => setActive(c.name)}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    active === c.name
                      ? "bg-[#0B3D66] text-white"
                      : "bg-white text-[#0B3D66] border border-[#E5E5E5] hover:border-[#1D9BD8]"
                  }`}
                >
                  {c.name}
                  <span className={`ml-2 text-xs ${active === c.name ? "text-white/70" : "text-[#4A4E69]"}`}>
                    {counts[c.name]?.open}/{counts[c.name]?.total}
                  </span>
                </button>
              ))}
            </div>
            {tabsScroll.overflowing && (
              <button
                type="button"
                onClick={() => scrollTabs(1)}
                disabled={!tabsScroll.right}
                aria-label="Scroll committees right"
                data-testid="committee-tabs-right"
                className="hidden md:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5E5E5] bg-white text-[#0B3D66] transition-colors hover:border-[#1D9BD8] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4E69]/60" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search portfolios"
                className="w-full h-10 rounded-full border border-[#E5E5E5] bg-white pl-10 pr-4 text-sm text-[#0B3D66] placeholder:text-[#4A4E69]/50 focus:outline-none focus:border-[#1D9BD8] focus:ring-1 focus:ring-[#1D9BD8]"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-[#0B3D66] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={onlyOpen}
                onChange={(e) => setOnlyOpen(e.target.checked)}
                className="h-4 w-4 accent-[#5E9E22]"
              />
              Available only
            </label>
          </div>
        </div>
      </div>

      <main className="flex-1 w-full max-w-7xl mx-auto px-6 md:px-12 py-8">
        {/* Legend */}
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#4A4E69] mb-6">
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#5E9E22]" /> Available</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#E5E5E5]" /> Allotted</span>
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#B45309]" /> Reserved</span>
        </div>

        {error && !data && (
          <div className="text-center py-20">
            <p className="text-[#4A4E69]">Couldn&rsquo;t load the matrix.</p>
            <button onClick={load} className="mt-4 rounded-full bg-[#1D9BD8] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#1283BC]">
              Try again
            </button>
          </div>
        )}

        {!data && !error && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="h-14 rounded-xl bg-white border border-[#E5E5E5] animate-pulse" />
            ))}
          </div>
        )}

        {data && groups.length === 0 && (
          <p className="text-center py-16 text-[#4A4E69]">No portfolios match.</p>
        )}

        <div className="space-y-8">
          {groups.map((g) => (
            <section key={g.name}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#4A4E69]">{g.name}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {g.items.map((item) => {
                  const st = statusOf(item);
                  const style = STYLE[st.key];
                  const closed = st.key === "allotted";
                  return (
                    <div
                      key={item.name}
                      title={item.name}
                      className={`relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border px-4 py-3 text-left ${
                        closed
                          ? "bg-[#F4F9F9] border-[#E5E5E5]"
                          : "bg-white border-[#E5E5E5]"
                      }`}
                    >
                      <span className={`absolute left-0 top-0 h-full w-1 ${style.bar}`} />
                      <span className={`truncate text-sm font-medium ${closed ? "text-[#4A4E69]/60" : "text-[#0B3D66]"}`}>
                        {item.name}
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${style.pill}`}>{st.text}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-10 text-center text-xs text-[#4A4E69]">
          Availability is live, but final allotment is by the Secretariat.
        </p>
      </main>
      <Footer />
      <WhatsAppFloat />
    </div>
  );
}
