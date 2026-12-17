// "use client" is added by tsup (banner): esbuild drops directives when bundling.
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  acceptAll,
  getServerSnapshot,
  getSnapshot,
  loadCookiePilot,
  rejectAll,
  showMyConsent,
  showSettings,
  subscribe,
  updateConsent,
  type ConsentCategory,
  type ConsentSnapshot,
  type ConsentUpdate,
  type LoadOptions,
  type OptionalCategory,
} from "cookiepilot";

export type {
  ConsentCategory,
  ConsentState,
  ConsentUpdate,
  LoadOptions,
  OptionalCategory,
} from "cookiepilot";

const ProviderContext = createContext(false);

export interface CookiePilotProviderProps extends LoadOptions {
  children?: ReactNode;
}

/**
 * Loads the banner once for the app. Put it high in the tree (root layout,
 * App). With `siteKey` it adds the widget script; without it, it adopts a
 * tag already on the page (CookiePilotScript, panel snippet, GTM).
 */
export function CookiePilotProvider({ children, ...options }: CookiePilotProviderProps) {
  const { siteKey, locale, debug, cdnUrl, apiUrl, nonce, timeoutMs } = options;
  useEffect(() => {
    // Errors land in the snapshot (useConsent().status === "error").
    loadCookiePilot({ siteKey, locale, debug, cdnUrl, apiUrl, nonce, timeoutMs }).catch(() => {});
  }, [siteKey, locale, debug, cdnUrl, apiUrl, nonce, timeoutMs]);
  return <ProviderContext.Provider value={true}>{children}</ProviderContext.Provider>;
}

export interface UseConsentResult extends ConsentSnapshot {
  hasConsent(category: ConsentCategory): boolean;
  acceptAll(): void;
  rejectAll(): void;
  updateConsent(update: ConsentUpdate): void;
  showSettings(): void;
  showMyConsent(): void;
}

/**
 * The visitor's consent, kept current. On the server and in the first client
 * render: status "loading", consent null (no hydration mismatch).
 */
export function useConsent(): UseConsentResult {
  const inProvider = useContext(ProviderContext);
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    // Child effects run before the Provider's: inside a Provider, leave the
    // loading to it, or a keyless call would start first.
    if (!inProvider) loadCookiePilot().catch(() => {});
  }, [inProvider]);
  return useMemo(
    () => ({
      ...state,
      hasConsent: (category: ConsentCategory) =>
        category === "necessary" || state.consent?.[category] === true,
      acceptAll,
      rejectAll,
      updateConsent,
      showSettings,
      showMyConsent,
    }),
    [state],
  );
}

export interface ConsentGateProps {
  category: OptionalCategory;
  children?: ReactNode;
  /** Rendered while there is no consent for the category (e.g. "Allow maps"). */
  fallback?: ReactNode;
}

/** Renders children only once the visitor has consented to `category`. */
export function ConsentGate({ category, children, fallback = null }: ConsentGateProps) {
  const { consent } = useConsent();
  return <>{consent?.[category] === true ? children : fallback}</>;
}
