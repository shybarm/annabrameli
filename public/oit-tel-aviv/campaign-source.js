// This standalone page does not mount the site's analytics route tracker.
// Save only the agreed campaign labels for subsequent forms in this tab.
(() => {
  const labels = { utm_source: "google", utm_medium: "cpc", utm_campaign: "oit_tel_aviv" };
  const params = new URLSearchParams(location.search);
  if (!Object.entries(labels).every(([key, value]) => params.get(key) === value)) return;
  try {
    const attribution = { ...labels, landing_page: "/oit-tel-aviv" };
    if (document.referrer) {
      const referrer = new URL(document.referrer);
      if (/^https?:$/.test(referrer.protocol)) attribution.referrer = referrer.origin;
    }
    sessionStorage.setItem("ga_utm_attribution", JSON.stringify(attribution));
  } catch { /* Forms and calling remain available when storage is disabled. */ }
})();
