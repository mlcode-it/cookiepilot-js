// Test helpers: a fake of the widget global the CDN script attaches.
// (Not shipped: tsup only bundles what the entry points import.)

export const KEY = "cp_live_0123456789abcdef0123456789abcdef";

export interface FakeWidget {
  version: string;
  ready?: Promise<void>;
  consent: Record<string, unknown> | null;
  calls: string[];
  getConsent(): Record<string, unknown> | null;
  acceptAll(): void;
  rejectAll(): void;
  updateConsent(p: Record<string, boolean>): void;
  showSettings(): void;
  hideSettings(): void;
  showMyConsent(): void;
  hideMyConsent(): void;
  emit(consent: Record<string, unknown>): void;
  finishInit(): void;
}

/** Behaves like packages/cmp-script: decisions emit `cookiepilot:consent`. */
export function installFakeWidget(opts: { withReady?: boolean; consent?: Record<string, unknown> | null } = {}): FakeWidget {
  let finish: () => void = () => {};
  const w: FakeWidget = {
    version: "0.1.0",
    ready: opts.withReady === false ? undefined : new Promise<void>((r) => (finish = r)),
    consent: opts.consent ?? null,
    calls: [],
    getConsent: () => w.consent,
    acceptAll() {
      w.calls.push("acceptAll");
      w.emit({ necessary: true, analytics: true, marketing: true, preferences: true, interactive: true });
    },
    rejectAll() {
      w.calls.push("rejectAll");
      w.emit({ necessary: true, analytics: false, marketing: false, preferences: false, interactive: true });
    },
    updateConsent(p) {
      w.calls.push(`updateConsent:${JSON.stringify(p)}`);
      w.emit({ ...(w.consent ?? {}), ...p, interactive: true });
    },
    showSettings: () => void w.calls.push("showSettings"),
    hideSettings: () => void w.calls.push("hideSettings"),
    showMyConsent: () => void w.calls.push("showMyConsent"),
    hideMyConsent: () => void w.calls.push("hideMyConsent"),
    emit(consent) {
      const { interactive: _i, ...stored } = consent;
      w.consent = stored;
      window.dispatchEvent(new CustomEvent("cookiepilot:consent", { detail: consent }));
    },
    finishInit: () => finish(),
  };
  (window as unknown as { CookiePilot: FakeWidget }).CookiePilot = w;
  return w;
}

/** A clean page: no widget, no tags, no SDK state. */
export function resetPage(): void {
  const w = window as unknown as Record<string, unknown>;
  delete w.CookiePilot;
  delete w.__cookiepilotSdk;
  document.head.innerHTML = "";
  document.body.innerHTML = "";
}

export function widgetTags(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('script[src*="cookiepilot.js"]'));
}
