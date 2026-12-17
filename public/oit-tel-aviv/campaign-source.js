// Standalone landing page, outside React. Only send allowlisted acquisition fields.
(() => {
  if (!/^\/oit-tel-aviv\/?$/.test(location.pathname)) return;
  const labels = { utm_source: "google", utm_medium: "cpc", utm_campaign: "oit_tel_aviv" };
  const params = new URLSearchParams(location.search);
  const tagged = Object.entries(labels).every(([key, value]) => params.get(key) === value);
  const page = new URL(location.origin + location.pathname);
  if (tagged) Object.entries(labels).forEach(([k,v]) => page.searchParams.set(k,v));
  let paid = tagged;
  for (const key of ["gclid", "wbraid", "gbraid"]) {
    const id = params.get(key);
    if (id && /^[a-z0-9_-]{1,256}$/i.test(id)) {
      page.searchParams.set(key, id);
      paid = true;
    }
  }
  let origin = "";
  try {
    if (document.referrer && /^https?:/.test(document.referrer)) origin = new URL(document.referrer).origin;
    if (paid) sessionStorage.setItem("ga_utm_attribution", JSON.stringify({
      ...labels, landing_page: "/oit-tel-aviv", referrer: origin,
    }));
  } catch { /* Contacts remain available without storage. */ }

  const ga = "G-671NNHCM9J";
  const event = (name, placement) => {
    try {
      window.gtag?.("event", name, {
        send_to: ga, cta_location: "oit_" + placement, transport_type: "beacon",
        page_location: page.href, page_referrer: origin, page_path: location.pathname,
      });
    } catch { /* Never block a call or message. */ }
  };
  const greeting = "שלום, אשמח לתאם תור בתל אביב אצל ד״ר אנה ברמלי" + (paid ? " (TA01)" : " (TA00)");
  const whatsapp = "https://wa.me/972555070399?text=" + encodeURIComponent(greeting);
  let recorded = false;
  document.querySelectorAll("[data-wa]").forEach(button => {
    button.addEventListener("click", () => {
      if (!recorded) event("whatsapp_click", button.dataset.wa);
      recorded = true;
      location.assign(whatsapp);
    });
    button.hidden = false;
  });
  const phones = document.querySelectorAll("a[data-dial]");
  phones.forEach(el => el.addEventListener("click", () => event("phone_click", el.dataset.dial)));
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  const config = {
    send_page_view: false, allow_ad_personalization_signals: false,
    page_location: page.href, page_referrer: origin,
  };
  window.gtag("js", new Date());
  window.gtag("config", ga, config);
  window.gtag("event", "page_view", { ...config, send_to: ga, page_path: location.pathname });
  window.gtag("config", "AW-18186381713", config);
  window.gtag("config", "AW-18186381713/CyUZCMS40ZYdEJHT-N9D", {
    ...config, phone_conversion_number: "055-507-0399",
    phone_conversion_callback: (_display, dial) => {
      const digits = String(dial ?? "").replace(/[ ()-]/g, "");
      if (/^\+?\d{7,15}$/.test(digits)) phones.forEach(el => el.setAttribute("href", "tel:" + digits));
    },
  });
  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "origin";
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + ga;
  document.head.appendChild(script);
})();
