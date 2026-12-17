# cookiepilot

The [CookiePilot](https://cookiepilot.io/?utm_source=npm&utm_medium=readme) cookie consent banner
for JavaScript, React and Next.js apps — GDPR, Google Consent Mode v2, Microsoft UET/Clarity
consent, 23 languages.

```bash
npm i cookiepilot      # or: pnpm add cookiepilot / yarn add cookiepilot
```

You need a site key (`cp_live_…`) from the
[CookiePilot panel](https://app.cookiepilot.io/?utm_source=npm&utm_medium=readme) — the banner's
texts, colours and categories are set there.

This package is a small loader (~1.9 KB min+gzip, no dependencies). It adds the CookiePilot
widget from `cdn.cookiepilot.io`, the same script the panel's HTML snippet uses, so banner
updates reach your site without a new release of your app.

## Next.js (App Router)

```tsx
// app/layout.tsx
import { CookiePilotHead, CookiePilotProvider, CookiePilotScript } from "cookiepilot/next";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <CookiePilotHead />                              {/* first in <head>, before GTM / gtag.js */}
        <CookiePilotScript siteKey="cp_live_…" />
      </head>
      <body>
        <CookiePilotProvider>{children}</CookiePilotProvider>
      </body>
    </html>
  );
}
```

`CookiePilotHead` inlines the Google Consent Mode v2 stub (all optional categories `denied`,
a returning visitor's decision restored) so tags in `<head>` never fire before it. Do not use
`next/script` with `strategy="beforeInteractive"` for it: in both routers that runs after the
other scripts in `<head>`.

**Pages Router:** put `<CookiePilotHead />` and `<CookiePilotScript siteKey="…" />` in
`pages/_document.tsx` inside `<Head>`, and `<CookiePilotProvider>` around `<Component />` in
`pages/_app.tsx`.

## React (Vite, CRA, …)

```tsx
import { CookiePilotProvider } from "cookiepilot/react";

createRoot(root).render(
  <CookiePilotProvider siteKey="cp_live_…">
    <App />
  </CookiePilotProvider>,
);
```

If Google tags are in your `index.html` (gtag.js, GTM), also paste the Consent Mode stub from
the panel (Installation → Step 1) as the **first** script in `<head>`: code in your bundle runs
too late to set the defaults before them.

## Using consent in components

```tsx
import { ConsentGate, useConsent } from "cookiepilot/react";

function Footer() {
  const { showSettings } = useConsent();
  return <button onClick={showSettings}>Cookie settings</button>;
}

function Map() {
  return (
    <ConsentGate category="preferences" fallback={<p>Allow preference cookies to see the map.</p>}>
      <EmbeddedMap />
    </ConsentGate>
  );
}
```

`useConsent()` returns `{ status, consent, hasConsent(category), acceptAll, rejectAll,
updateConsent, showSettings, showMyConsent }`. `status` is `"loading"` on the server and in the
first render (no hydration mismatch), then `"ready"`, or `"error"` when the widget could not load
(ad blocker, CSP, invalid key). `consent` is `null` until the visitor decides.

**Trackers you import from npm** (e.g. `react-ga4`, a pixel SDK) are part of your bundle: no
consent tool can block them for you. Start them only after consent — `hasConsent("analytics")`,
`<ConsentGate>` or `onConsentChange`.

## Plain JavaScript

```ts
import { loadCookiePilot, onConsentChange, hasConsent } from "cookiepilot";

const cookiepilot = await loadCookiePilot({ siteKey: "cp_live_…" });

if (hasConsent("analytics")) startAnalytics();
onConsentChange(({ consent, interactive }) => {
  if (consent.analytics) startAnalytics();
});
cookiepilot.showSettings();
```

`loadCookiePilot()` is safe to call many times (React StrictMode, HMR): one script, one
Promise. Without `siteKey` it adopts a CookiePilot tag already on the page (panel snippet, GTM,
a CMS plugin).

### Options

| Option | Default | |
|---|---|---|
| `siteKey` | — | `cp_live_…` from the panel |
| `locale` | `<html lang>` | Force the banner language |
| `nonce` | — | CSP nonce for the script tag (also a prop of `CookiePilotHead`) |
| `timeoutMs` | `10000` | Reject with `reason: "timeout"` if the widget does not start |
| `debug` | `false` | Widget logs in the console |
| `cdnUrl`, `apiUrl` | CookiePilot | Self-hosting / development only |

### API

`loadCookiePilot(options) → Promise<CookiePilotApi>`, `getConsent()`, `hasConsent(category)`,
`acceptAll()`, `rejectAll()`, `updateConsent({ analytics?, marketing?, preferences? })`,
`showSettings()`, `hideSettings()`, `showMyConsent()`, `hideMyConsent()`,
`onConsentChange(cb) → unsubscribe`. Categories: `necessary` (always true), `analytics`,
`marketing`, `preferences`. On the server every function is a no-op and reads no consent.

Errors are `CookiePilotLoadError` with `reason`: `"timeout"`, `"script-error"`, `"ssr"` or
`"invalid-key"`.

## Content Security Policy

Allow `script-src https://cdn.cookiepilot.io` and `connect-src https://api.cookiepilot.io`, and
pass your nonce to `CookiePilotHead` / `CookiePilotScript` / `CookiePilotProvider`.

## License

MIT for this package. The CookiePilot service and widget are covered by the
[CookiePilot terms](https://cookiepilot.io/en/terms).
