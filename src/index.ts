/**
 * cookiepilot — loader for the CookiePilot consent banner.
 *
 * The package does not bundle the banner. It adds the same
 * `<script async src="https://cdn.cookiepilot.io/cookiepilot.js">` tag the
 * panel gives out (with data-platform="npm"), waits until the widget has
 * finished starting and hands back a typed API. Fixes to the banner reach
 * every site without a new package release.
 *
 * Safe to import on a server: nothing touches window/document at module
 * level, and every function is a no-op (or resolves to "no consent") there.
 *
 * Spec: docs/specs/npm-sdk.md in the CookiePilot monorepo.
 */

declare const __SDK_VERSION__: string;

/** Version of this package (not of the widget on the CDN, see `api.version`). */
export const SDK_VERSION: string =
  typeof __SDK_VERSION__ === "string" ? __SDK_VERSION__ : "0.0.0-dev";

export const DEFAULT_CDN_URL = "https://cdn.cookiepilot.io";

export type ConsentCategory = "necessary" | "analytics" | "marketing" | "preferences";
export type OptionalCategory = Exclude<ConsentCategory, "necessary">;

export interface ConsentState {
  /** Always true: necessary cookies need no consent. */
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  preferences: boolean;
}

export interface ConsentChange {
  consent: ConsentState;
  /**
   * true: the visitor just decided (banner, settings, acceptAll() …).
   * false: a stored decision replayed on page load, an import or a migration.
   */
  interactive: boolean;
}

export interface LoadOptions {
  /**
   * Site key `cp_live_…` from the CookiePilot panel. Without it the loader
   * only adopts a widget tag someone else added (panel snippet, GTM, plugin).
   */
  siteKey?: string;
  /** Banner language. By default the widget follows `<html lang>`. */
  locale?: string;
  debug?: boolean;
  /** Default https://cdn.cookiepilot.io. */
  cdnUrl?: string;
  /** Default: derived by the widget from cdnUrl (cdn. → api.). */
  apiUrl?: string;
  /** CSP nonce for the injected `<script>`. */
  nonce?: string;
  /**
   * How long to wait for the widget script to run (ad blocker, CSP, offline)
   * before the Promise rejects with reason "timeout". Default 10000 ms.
   */
  timeoutMs?: number;
}

export type ConsentUpdate = Partial<Record<OptionalCategory, boolean>>;

export interface CookiePilotApi {
  /** Version of the widget served by the CDN. */
  readonly version: string;
  /** The visitor's decision, or null when there is none yet. */
  getConsent(): ConsentState | null;
  /** "necessary" is always true; without a decision every other category is false. */
  hasConsent(category: ConsentCategory): boolean;
  acceptAll(): void;
  rejectAll(): void;
  updateConsent(update: ConsentUpdate): void;
  showSettings(): void;
  hideSettings(): void;
  showMyConsent(): void;
  hideMyConsent(): void;
  /** Called on every decision and change; returns the unsubscribe function. */
  onConsentChange(callback: (change: ConsentChange) => void): () => void;
}

export type LoadErrorReason = "timeout" | "script-error" | "ssr" | "invalid-key";

export class CookiePilotLoadError extends Error {
  readonly reason: LoadErrorReason;
  constructor(reason: LoadErrorReason, message: string) {
    super(message);
    this.name = "CookiePilotLoadError";
    this.reason = reason;
  }
}

/** Status of the SDK in this page, for UI bindings (React's useConsent). */
export interface ConsentSnapshot {
  status: "loading" | "ready" | "error";
  consent: ConsentState | null;
  error?: CookiePilotLoadError;
}

// ---------------------------------------------------------------------------
// The widget's own global, as packages/cmp-script attaches it.

interface WidgetGlobal {
  version: string;
  /** Since widget 2026-12 (npm SDK E1); older widgets have no `ready`. */
  ready?: Promise<void>;
  getConsent(): Record<string, unknown> | null;
  acceptAll(): void;
  rejectAll(): void;
  updateConsent(partial: Record<string, boolean>): void;
  showSettings(): void;
  hideSettings(): void;
  showMyConsent(): void;
  hideMyConsent(): void;
}

const KEY_RE = /^cp_live_[a-f0-9]{32}$/;
const WIDGET_SELECTOR = 'script[data-cpkey], script[src*="cookiepilot.js"]';
const POLL_MS = 50;
const DEFAULT_TIMEOUT_MS = 10_000;

const isBrowser = (): boolean =>
  typeof window !== "undefined" && typeof document !== "undefined";

function widget(): WidgetGlobal | undefined {
  if (!isBrowser()) return undefined;
  const cp = (window as unknown as { CookiePilot?: WidgetGlobal }).CookiePilot;
  return cp && typeof cp.version === "string" ? cp : undefined;
}

function normalize(raw: unknown): ConsentState | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  return {
    necessary: true,
    analytics: c.analytics === true,
    marketing: c.marketing === true,
    preferences: c.preferences === true,
  };
}

function debugLog(debug: boolean | undefined, ...args: unknown[]): void {
  if (debug) console.warn("[cookiepilot]", ...args);
}

// ---------------------------------------------------------------------------
// State shared by every copy of this module on the page (ESM + CJS builds,
// two bundles of one app): it lives on window, so there is one loader and one
// script tag whichever copy runs first.

interface SharedState {
  loading?: Promise<CookiePilotApi>;
}

function shared(): SharedState {
  const w = window as unknown as { __cookiepilotSdk?: SharedState };
  return (w.__cookiepilotSdk ??= {});
}

// Snapshot for UI bindings. Per module copy; driven by window events and the
// shared loader, so copies agree.
let snapshot: ConsentSnapshot = { status: "loading", consent: null };
const SERVER_SNAPSHOT: ConsentSnapshot = { status: "loading", consent: null };
const listeners = new Set<() => void>();
let listening = false;

function setSnapshot(next: ConsentSnapshot): void {
  snapshot = next;
  listeners.forEach((l) => l());
}

function onWidgetConsent(event: Event): void {
  const consent = normalize((event as CustomEvent).detail);
  if (consent) setSnapshot({ ...snapshot, consent });
}

function startListening(): void {
  if (listening || !isBrowser()) return;
  listening = true;
  window.addEventListener("cookiepilot:consent", onWidgetConsent);
}

/** Current snapshot (React: useSyncExternalStore). */
export function getSnapshot(): ConsentSnapshot {
  return snapshot;
}

/** Snapshot rendered on a server: always "loading", no consent. */
export function getServerSnapshot(): ConsentSnapshot {
  return SERVER_SNAPSHOT;
}

/** Subscribe to snapshot changes; returns the unsubscribe function. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  startListening();
  return () => {
    listeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Loader

function existingTag(): Element | null {
  return document.querySelector(WIDGET_SELECTOR);
}

function injectScript(options: LoadOptions & { siteKey: string }): HTMLScriptElement {
  const cdn = (options.cdnUrl || DEFAULT_CDN_URL).replace(/\/+$/, "");
  const script = document.createElement("script");
  // pl/sdk only mark npm installs in the CDN access log (spec D5); the widget
  // reads neither.
  script.src = `${cdn}/cookiepilot.js?pl=npm&sdk=${encodeURIComponent(SDK_VERSION)}`;
  script.async = true;
  script.setAttribute("data-cpkey", options.siteKey);
  script.setAttribute("data-platform", "npm");
  if (options.locale) script.setAttribute("data-locale", options.locale);
  if (options.apiUrl) script.setAttribute("data-api", options.apiUrl);
  if (options.debug) script.setAttribute("data-debug", "true");
  if (options.nonce) script.nonce = options.nonce;
  document.head.appendChild(script);
  return script;
}

function api(): CookiePilotApi {
  const w = widget()!;
  return {
    version: w.version,
    getConsent,
    hasConsent,
    acceptAll: () => w.acceptAll(),
    rejectAll: () => w.rejectAll(),
    updateConsent: (update) => w.updateConsent(update as Record<string, boolean>),
    showSettings: () => w.showSettings(),
    hideSettings: () => w.hideSettings(),
    showMyConsent: () => w.showMyConsent(),
    hideMyConsent: () => w.hideMyConsent(),
    onConsentChange,
  };
}

function waitForWidget(options: LoadOptions, script: HTMLScriptElement | null): Promise<CookiePilotApi> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Promise<CookiePilotApi>((resolve, reject) => {
    let settled = false;
    // Assigned below, before anything can call stop().
    const stop = () => {
      clearInterval(poll);
      clearTimeout(timer);
    };
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      stop();
      fn();
    };
    const fail = (reason: LoadErrorReason, message: string) =>
      done(() => reject(new CookiePilotLoadError(reason, message)));

    const found = () => {
      const w = widget();
      if (!w) return;
      stop();
      // The widget may still undo the consent it read from the cookie
      // (policy-version bump, Cookiebot import) until init() ends: wait for
      // `ready`. An old widget has none, and a tag without a key never runs
      // init(), so never wait longer than timeoutMs for it.
      const ready = w.ready
        ? Promise.race([w.ready, new Promise<void>((r) => setTimeout(r, timeoutMs))])
        : Promise.resolve();
      ready.then(() => done(() => resolve(api())));
    };

    if (script) {
      script.addEventListener("error", () =>
        fail("script-error", "The CookiePilot script failed to load (blocked, offline or CSP)."),
      );
    }
    const poll = setInterval(found, POLL_MS);
    const timer = setTimeout(
      () => fail("timeout", `CookiePilot did not start within ${timeoutMs} ms.`),
      timeoutMs,
    );
    found();
  });
}

/**
 * Loads the banner (once per page) and resolves with its API when the widget
 * has finished starting. Repeated calls — React StrictMode, HMR, several
 * components — return the same Promise and never add a second script.
 */
export function loadCookiePilot(options: LoadOptions = {}): Promise<CookiePilotApi> {
  if (!isBrowser()) {
    return Promise.reject(
      new CookiePilotLoadError("ssr", "loadCookiePilot() runs in a browser only."),
    );
  }
  if (options.siteKey !== undefined && !KEY_RE.test(options.siteKey)) {
    const error = new CookiePilotLoadError(
      "invalid-key",
      "Invalid CookiePilot site key: expected cp_live_ followed by 32 hex characters.",
    );
    setSnapshot({ ...snapshot, status: "error", error });
    return Promise.reject(error);
  }
  startListening();

  // A key given after a keyless call (adoption) still gets its tag added.
  let script: HTMLScriptElement | null = null;
  const tag = existingTag();
  if (!tag && !widget() && options.siteKey) {
    script = injectScript({ ...options, siteKey: options.siteKey });
  } else if (tag && options.siteKey && tag.getAttribute("data-cpkey") !== options.siteKey) {
    debugLog(options.debug, "a CookiePilot tag is already on the page; its key wins over siteKey");
  }

  const state = shared();
  if (state.loading && !script) return track(state.loading);
  const loading = waitForWidget(options, script);
  state.loading = loading;
  // A failed load may be retried (e.g. after the visitor allowed the script).
  loading.catch(() => {
    if (state.loading === loading) state.loading = undefined;
  });
  return track(loading);
}

function track(loading: Promise<CookiePilotApi>): Promise<CookiePilotApi> {
  loading.then(
    () => setSnapshot({ status: "ready", consent: getConsent() }),
    (error: CookiePilotLoadError) => setSnapshot({ ...snapshot, status: "error", error }),
  );
  return loading;
}

// ---------------------------------------------------------------------------
// Synchronous API: before the widget runs (and on a server) these read "no
// consent" and do nothing. Actions are not queued: a consent click has to come
// from the visitor, in the moment they click.

function call(action: (w: WidgetGlobal) => void): void {
  const w = widget();
  if (w) action(w);
}

export function getConsent(): ConsentState | null {
  return normalize(widget()?.getConsent());
}

export function hasConsent(category: ConsentCategory): boolean {
  if (category === "necessary") return true;
  return getConsent()?.[category] === true;
}

export function acceptAll(): void {
  call((w) => w.acceptAll());
}

export function rejectAll(): void {
  call((w) => w.rejectAll());
}

export function updateConsent(update: ConsentUpdate): void {
  call((w) => w.updateConsent(update as Record<string, boolean>));
}

export function showSettings(): void {
  call((w) => w.showSettings());
}

export function hideSettings(): void {
  call((w) => w.hideSettings());
}

export function showMyConsent(): void {
  call((w) => w.showMyConsent());
}

export function hideMyConsent(): void {
  call((w) => w.hideMyConsent());
}

/**
 * Called on every decision and change (also a returning visitor's stored
 * decision replayed on load, with interactive: false). No replay for a
 * callback added later: read getConsent() for the current state.
 */
export function onConsentChange(callback: (change: ConsentChange) => void): () => void {
  if (!isBrowser()) return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent).detail as Record<string, unknown> | null;
    const consent = normalize(detail);
    if (consent) callback({ consent, interactive: detail?.interactive === true });
  };
  window.addEventListener("cookiepilot:consent", handler);
  return () => window.removeEventListener("cookiepilot:consent", handler);
}
