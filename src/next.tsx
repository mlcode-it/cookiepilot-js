/**
 * cookiepilot/next — server-renderable tags for the document <head>.
 *
 * Both render plain tags into the HTML so they run as early as a snippet
 * pasted from the panel. Not next/script `beforeInteractive`: measured on
 * Next 15.5 and 16.5 (App and Pages Router) it runs after the synchronous
 * tags in <head>, too late for Google Consent Mode defaults (spec, E0).
 */
import { DEFAULT_CDN_URL, SDK_VERSION, type LoadOptions } from "cookiepilot";
import { STUB_INLINE_CODE } from "./stub-inline.js";

export {
  ConsentGate,
  CookiePilotProvider,
  useConsent,
  type ConsentGateProps,
  type CookiePilotProviderProps,
  type UseConsentResult,
} from "cookiepilot/react";

const KEY_RE = /^cp_live_[a-f0-9]{32}$/;

export interface CookiePilotHeadProps {
  /** CSP nonce for the inline script. */
  nonce?: string;
}

/**
 * Inline Google Consent Mode v2 stub (+ Microsoft UET/Clarity defaults and a
 * returning visitor's stored decision). Must be the first script in <head>,
 * before gtag.js / GTM. The same code the widget itself starts with.
 */
export function CookiePilotHead({ nonce }: CookiePilotHeadProps) {
  return (
    <script
      id="cookiepilot-stub"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: STUB_INLINE_CODE }}
    />
  );
}

export type CookiePilotScriptProps = Omit<LoadOptions, "siteKey" | "timeoutMs"> & {
  siteKey: string;
};

/** The widget tag, async, in the server-rendered HTML. */
export function CookiePilotScript({
  siteKey,
  locale,
  debug,
  cdnUrl,
  apiUrl,
  nonce,
}: CookiePilotScriptProps) {
  if (!KEY_RE.test(siteKey)) {
    console.error(
      "[cookiepilot] CookiePilotScript: invalid siteKey (expected cp_live_ + 32 hex characters); nothing rendered.",
    );
    return null;
  }
  const cdn = (cdnUrl || DEFAULT_CDN_URL).replace(/\/+$/, "");
  return (
    <script
      async
      src={`${cdn}/cookiepilot.js?pl=npm&sdk=${encodeURIComponent(SDK_VERSION)}`}
      data-cpkey={siteKey}
      data-platform="npm"
      data-locale={locale || undefined}
      data-api={apiUrl || undefined}
      data-debug={debug ? "true" : undefined}
      nonce={nonce}
    />
  );
}
