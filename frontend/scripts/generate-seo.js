/* Post-build SEO snapshots.
 *
 * Creates a small static HTML entry for every route that carries the correct
 * title, description, canonical URL, robots directive and social cards. This
 * matters for crawlers and link-preview bots that read the initial HTML without
 * running the React app. The React app still renders the full page as before.
 */
const fs = require("fs");
const path = require("path");

const config = require("../src/seo-routes.json");
const buildDir = path.resolve(__dirname, "..", "build");
const baseIndexPath = path.join(buildDir, "index.html");

if (!fs.existsSync(baseIndexPath)) {
  throw new Error("frontend/build/index.html not found. Run the frontend build first.");
}

const baseHtml = fs.readFileSync(baseIndexPath, "utf8");

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const escapeXml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const canonicalFor = (route) => {
  const canonicalPath = route.canonicalPath || route.path;
  return `${config.siteUrl}${canonicalPath === "/" ? "/" : canonicalPath}`;
};

function replaceTag(html, regex, replacement, label) {
  if (!regex.test(html)) {
    throw new Error(`Could not find ${label} in frontend/build/index.html`);
  }
  return html.replace(regex, replacement);
}

function renderRouteHtml(route) {
  const canonical = canonicalFor(route);
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);
  const image = escapeHtml(config.image.url);
  const imageAlt = escapeHtml(config.image.alt);

  let html = baseHtml;

  html = replaceTag(html, /<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${title}</title>`, "title");

  const metaTags = [
    ["description", "name", "description", description],
    ["robots", "name", "robots", escapeHtml(route.robots)],
    ["og:type", "property", "og:type", "website"],
    ["og:site_name", "property", "og:site_name", escapeHtml(config.siteName)],
    ["og:locale", "property", "og:locale", escapeHtml(config.locale)],
    ["og:title", "property", "og:title", title],
    ["og:description", "property", "og:description", description],
    ["og:url", "property", "og:url", escapeHtml(canonical)],
    ["og:image", "property", "og:image", image],
    ["og:image:width", "property", "og:image:width", String(config.image.width)],
    ["og:image:height", "property", "og:image:height", String(config.image.height)],
    ["og:image:alt", "property", "og:image:alt", imageAlt],
    ["twitter:card", "name", "twitter:card", "summary_large_image"],
    ["twitter:title", "name", "twitter:title", title],
    ["twitter:description", "name", "twitter:description", description],
    ["twitter:image", "name", "twitter:image", image],
    ["twitter:image:alt", "name", "twitter:image:alt", imageAlt],
  ];

  for (const [seoKey, attribute, key, content] of metaTags) {
    const regex = new RegExp(`<meta\\b[^>]*data-seo="${seoKey}"[^>]*>`, "i");
    const replacement = `<meta ${attribute}="${key}" content="${content}" data-seo="${seoKey}"/>`;
    html = replaceTag(html, regex, replacement, `meta ${seoKey}`);
  }

  html = replaceTag(
    html,
    /<link\b[^>]*data-seo="canonical"[^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(canonical)}" data-seo="canonical"/>`,
    "canonical link",
  );

  // The hero photo preload is only useful on the landing page.
  if (route.path !== "/") {
    html = html.replace(/<link\b[^>]*data-seo-preload="home"[^>]*>/gi, "");
  }

  return html;
}

function writeRoute(route) {
  const html = renderRouteHtml(route);
  if (route.path === "/") {
    fs.writeFileSync(baseIndexPath, html);
    return;
  }
  const routeDir = path.join(buildDir, route.path.replace(/^\/+/, ""));
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, "index.html"), html);
}

function writeSitemap() {
  const entries = config.routes
    .filter((route) => route.indexable)
    .map((route) => {
      const lines = [`    <loc>${escapeXml(canonicalFor(route))}</loc>`];
      if (route.changefreq) lines.push(`    <changefreq>${escapeXml(route.changefreq)}</changefreq>`);
      if (route.priority) lines.push(`    <priority>${escapeXml(route.priority)}</priority>`);
      return `  <url>\n${lines.join("\n")}\n  </url>`;
    })
    .join("\n");

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
  fs.writeFileSync(path.join(buildDir, "sitemap.xml"), sitemap);
}

for (const route of config.routes) {
  writeRoute(route);
}
writeSitemap();

console.log(`SEO snapshots generated for ${config.routes.length} routes and sitemap.xml written.`);
