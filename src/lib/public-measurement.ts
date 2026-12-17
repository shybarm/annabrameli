import { GA_MEASUREMENT_ID, acquisitionPageLocation, publicPath, sanitizeAttribution } from "./analytics";

// Do not load a Google tag on a staff, token-bearing or patient page.
// If already loaded on this SPA visit, disable automatic as well as manual events.
export function setPublicMeasurement(path: string) {
  const enabled = Boolean(publicPath(path));
  Object.assign(window, {
    ["ga-disable-" + GA_MEASUREMENT_ID]: !enabled,
    "ga-disable-AW-18186381713": !enabled,
  });
  if (!enabled || window.gtag) return;
  const queue = window.dataLayer = window.dataLayer || [];
  window.gtag = function () { queue.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID, {
    send_page_view: false,
    allow_ad_personalization_signals: false,
    page_location: acquisitionPageLocation(window.location.href),
    page_referrer: sanitizeAttribution({ referrer: document.referrer }).referrer ?? "",
  });
  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "origin";
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_MEASUREMENT_ID;
  document.head.appendChild(script);
}
