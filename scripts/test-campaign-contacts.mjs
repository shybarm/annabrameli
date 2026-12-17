// Offline: never navigate to a provider, upload a conversion or initiate a call.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { Window } from "happy-dom";
import { privateWhatsAppUrl, inboundSource } from "../src/lib/clinic-whatsapp.ts";

const paid = "?utm_source=google&utm_medium=cpc&utm_campaign=allergy_private&email=test@example.org";
for (const [search, code] of [[paid,"PR01"],["?gclid=ABC_test-22","PR01"],["?utm_medium=organic","PR00"],["","PR00"]]) {
  const url = new URL(privateWhatsAppUrl(search));
  assert.equal(url.pathname, "/972555070399");
  assert.ok(url.searchParams.get("text").endsWith("(" + code + ")"));
  assert.ok(!decodeURIComponent(url.href).includes("@"));
  const msg = { channel:"whatsapp", body:url.searchParams.get("text"), delivery_status:"received", metadata:{kind:"message",direction:"incoming"} };
  assert.equal(inboundSource(msg),code);
  assert.equal(inboundSource({ ...msg, metadata:{kind:"message",direction:"outgoing"} }),undefined);
  assert.equal(inboundSource({ ...msg, delivery_status:"sent" }),undefined);
  assert.equal(inboundSource({ ...msg, body:"ordinary text" }),undefined);
}

const js = (file) => ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{ module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022 }}).outputText;
const loc = new URL("https://ihaveallergy.com/allergist-private" + paid);
const store = new Map(), scripts = [];
const doc = { referrer:"https://example.com/?s=secret", head:{appendChild:s=>scripts.push(s)}, createElement:()=>({}) };
const ctx = vm.createContext({window:{location:loc},document:doc,URL,URLSearchParams,exports:{},
  sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
  require:name=>name==="./geo/attribution"?vm.runInNewContext(js("src/lib/geo/attribution.ts")+";exports",{exports:{},URL}):({PUBLIC_ROUTES:["/allergist-private"]})});
vm.runInContext(js("src/lib/analytics.ts"),ctx);
const helpers = ctx.exports;
ctx.exports = {}; ctx.require = () => helpers;
vm.runInContext(js("src/lib/public-measurement.ts"),ctx);
const set = ctx.exports.setPublicMeasurement;
set("/admin/patients/x");
assert.equal(scripts.length,0);
set(loc.pathname);set(loc.pathname);
assert.equal(scripts.length,1);
helpers.captureUtmFromUrl();
helpers.trackWhatsAppClick("hero");helpers.trackWhatsAppClick("form");
assert.equal(ctx.window.dataLayer.filter(e=>e[1]==="whatsapp_click").length,1);
assert.ok(!/secret|example.org|972555|PR01/.test(JSON.stringify(ctx.window.dataLayer)));
set("/admin/patients/x");
assert.equal(ctx.window["ga-disable-G-671NNHCM9J"],true);
assert.equal(ctx.window["ga-disable-AW-18186381713"],true);

for (const [search,code] of [[paid.replace("allergy_private","oit_tel_aviv"),"TA01"],["","TA00"]]) {
  const window = new Window({url:"https://ihaveallergy.com/oit-tel-aviv/" + search, settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true,disableJavaScriptEvaluation:true}});
  const {document}=window;
  const html=readFileSync("public/oit-tel-aviv/index.html","utf8");
  document.body.innerHTML=html.split("<body>")[1].split("</body>")[0].replace(/<img[^>]*>/g,"");
  const nav=[];
  const location={pathname:"/oit-tel-aviv/",search,origin:"https://ihaveallergy.com",assign:url=>nav.push(url)};
  document.head.appendChild=()=>{};
  vm.runInNewContext(readFileSync("public/oit-tel-aviv/campaign-source.js","utf8"),{location,window,document,URL,URLSearchParams,sessionStorage:window.sessionStorage});
  const entries=window.dataLayer;
  assert.equal(entries.filter(e=>e[1]==="page_view").length,1);
  assert.equal(document.querySelectorAll("[data-wa]").length,2);
  for(const b of document.querySelectorAll("[data-wa]")) { assert.equal(b.hidden,false);b.click(); }
  assert.equal(entries.filter(e=>e[1]==="whatsapp_click").length,1);
  assert.equal(nav.length,2);
  assert.ok(nav.every(u=>new URL(u).searchParams.get("text").endsWith("("+code+")")));
  assert.ok(!/example.org|TA01|TA00/.test(JSON.stringify(entries)));
  const swap=entries.find(e=>e[2]?.phone_conversion_callback)[2].phone_conversion_callback;
  swap("mock","+97235550000");
  assert.equal(document.querySelectorAll('a[href="tel:+97235550000"]').length,3);
  await window.happyDOM.abort();
}
console.log("Campaign checks passed: public-only tags, no PII, paid vs direct, dedup, mobile handoff and call forwarding.");
