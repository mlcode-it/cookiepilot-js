// COPY of packages/cmp-script/src/stub-inline.js — the single source. Do not edit here:
// change it in cmp-script and run `node scripts/sync-stub.mjs` (src/stub-inline.test.ts fails
// while the two differ). Kept in this package so the public mirror builds on its own.

// GCM stub inline code - runs synchronously BEFORE the widget IIFE.
// Sets consent defaults immediately so GTM sees them on load. Also sets the
// Microsoft UET + Clarity defaults once per page and sends a returning
// visitor's stored decision to them (same logic as src/stub.ts).
//
// Single source: esbuild.config.js prepends it to dist/cookiepilot.js, and the
// npm SDK (packages/js-sdk, CookiePilotHead) inlines it in a page's <head>.
// Plain JS on purpose (no build step): both read this file as-is.
export const STUB_INLINE_CODE = `
(function(){
  window.dataLayer=window.dataLayer||[];
  var d={ad_storage:"denied",ad_user_data:"denied",
    ad_personalization:"denied",analytics_storage:"denied",
    functionality_storage:"denied",personalization_storage:"denied",
    security_storage:"granted",wait_for_update:500};
  var h=false;
  try{for(var i=0;i<window.dataLayer.length;i++){
    var e=window.dataLayer[i];
    if(e&&e[0]==="consent"&&e[1]==="default"){h=true;break}
  }}catch(e){}
  if(!h&&window.dataLayer.length){window.dataLayer.unshift(["consent","default",d])}
  window.gtag=window.gtag||function(){window.dataLayer.push(arguments)};
  if(!h){window.gtag("consent","default",d)}
  var w=window;try{w.uetq=w.uetq||[];if(!w.clarity){w.clarity=function(){(w.clarity.q=w.clarity.q||[]).push(arguments)};w.clarity.cp=1}if(!w.__cpMs){w.__cpMs=1;w.uetq.push("consent","default",{ad_storage:"denied"});w.clarity("consentv2",{ad_Storage:"denied",analytics_Storage:"denied"})}}catch(x){}
  try{if(window.__cpConsentLoaded)return;
    var m=document.cookie.match(/(^| )cookiepilot_consent=([^;]+)/);
    if(m){var c=JSON.parse(decodeURIComponent(m[2]));
      window.gtag("consent","update",{analytics_storage:c.analytics?"granted":"denied",
        ad_storage:c.marketing?"granted":"denied",ad_user_data:c.marketing?"granted":"denied",
        ad_personalization:c.marketing?"granted":"denied",
        functionality_storage:c.preferences?"granted":"denied",
        personalization_storage:c.preferences?"granted":"denied",
        security_storage:"granted"});
      try{w.uetq.push("consent","update",{ad_storage:c.marketing?"granted":"denied"});w.clarity("consentv2",{ad_Storage:c.marketing?"granted":"denied",analytics_Storage:c.analytics?"granted":"denied"})}catch(x){}window.__cpConsentLoaded=true}}catch(e){}
})();`;
