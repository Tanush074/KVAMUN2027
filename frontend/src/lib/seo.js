import seoConfig from "@/seo-routes.json";

const ROUTES = new Map(seoConfig.routes.map((route) => [route.path, route]));

const normalizePath = (pathname) => {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
};

const canonicalUrl = (path) => `${seoConfig.siteUrl}${path === "/" ? "/" : path}`;

function setMeta(attribute, key, content, seoKey) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector(`meta[data-seo="${seoKey}"]`);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("data-seo", seoKey);
    document.head.appendChild(el);
  }
  el.setAttribute(attribute, key);
  el.setAttribute("content", content);
}

function setCanonical(href) {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector('link[data-seo="canonical"]');
  if (!href) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    el.setAttribute("data-seo", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/**
 * Keep titles, descriptions, canonical URLs, social cards and robots directives
 * in sync while navigating the single-page app. No visual DOM is rendered.
 */
export function applyRouteSeo(pathname) {
  if (typeof document === "undefined") return;

  const normalized = normalizePath(pathname);
  const route = ROUTES.get(normalized);
  const meta = route || {
    title: "Page Not Found | KVAMUN 2027",
    description: "The page you are looking for could not be found on the KVAMUN 2027 website.",
    robots: "noindex, nofollow",
    indexable: false,
  };

  const canonical = route ? canonicalUrl(meta.canonicalPath || normalized) : "";

  document.title = meta.title;
  setMeta("name", "description", meta.description, "description");
  setMeta("name", "robots", meta.robots, "robots");
  setCanonical(canonical);

  setMeta("property", "og:type", "website", "og:type");
  setMeta("property", "og:site_name", seoConfig.siteName, "og:site_name");
  setMeta("property", "og:locale", seoConfig.locale, "og:locale");
  setMeta("property", "og:title", meta.title, "og:title");
  setMeta("property", "og:description", meta.description, "og:description");
  setMeta("property", "og:url", canonical, "og:url");
  setMeta("property", "og:image", seoConfig.image.url, "og:image");
  setMeta("property", "og:image:width", String(seoConfig.image.width), "og:image:width");
  setMeta("property", "og:image:height", String(seoConfig.image.height), "og:image:height");
  setMeta("property", "og:image:alt", seoConfig.image.alt, "og:image:alt");

  setMeta("name", "twitter:card", "summary_large_image", "twitter:card");
  setMeta("name", "twitter:title", meta.title, "twitter:title");
  setMeta("name", "twitter:description", meta.description, "twitter:description");
  setMeta("name", "twitter:image", seoConfig.image.url, "twitter:image");
  setMeta("name", "twitter:image:alt", seoConfig.image.alt, "twitter:image:alt");
}
