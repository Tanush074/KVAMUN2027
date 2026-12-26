import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { applyRouteSeo } from "@/lib/seo";

// Updates document metadata on client-side route changes without changing the UI.
export function SeoManager() {
  const location = useLocation();
  useEffect(() => {
    applyRouteSeo(location.pathname);
  }, [location.pathname]);
  return null;
}
