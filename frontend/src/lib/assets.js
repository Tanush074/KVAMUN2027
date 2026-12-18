// Site images and external links in one place.
//
// Images live in frontend/public/images/ — replace the files (same name) to change them.
export const LOGO_SRC = "/images/logo.jpeg";

// Photo beside "Why delegates choose us". Put your own at public/images/why-attend.webp.
// Until that file exists the page falls back to the remote copy below, so DOWNLOAD IT AND SAVE IT
// AS public/images/why-attend.webp, then delete WHY_ATTEND_FALLBACK (a third-party link can disappear).
export const WHY_ATTEND_SRC = "/images/why-attend.webp";
export const WHY_ATTEND_FALLBACK =
  "https://customer-assets-0z36b82j.emergentagent.net/job_model-un-3--8bjbx6f6/artifacts/7230124125ee5bac__MG_7507.webp";

// Optional "what is an MUN" guide shown on the home page. Set to "" to hide the link.
export const MUN_GUIDE_URL = "https://model-un-hub-5.emergent.host/#rop";

// onError handler: swap to the fallback image once if the primary one fails to load.
export const withFallback = (fallback) => (e) => {
  if (fallback && e.currentTarget.dataset.fb !== "1") {
    e.currentTarget.dataset.fb = "1";
    e.currentTarget.src = fallback;
  }
};
