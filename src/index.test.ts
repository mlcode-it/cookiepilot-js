import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeWidget, KEY, resetPage, widgetTags } from "./test-utils";

type Sdk = typeof import("./index");
let sdk: Sdk;

beforeEach(async () => {
  resetPage();
  vi.resetModules();
  sdk = await import("./index");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("loadCookiePilot: the script tag", () => {
  it("adds one async tag with the key, data-platform=npm and the npm marker", () => {
    sdk.loadCookiePilot({ siteKey: KEY, locale: "pl", debug: true, nonce: "n0nce" }).catch(() => {});
    const [tag] = widgetTags();
    expect(widgetTags()).toHaveLength(1);
    expect(tag.async).toBe(true);
    expect(tag.getAttribute("data-cpkey")).toBe(KEY);
    expect(tag.getAttribute("data-platform")).toBe("npm");
    expect(tag.getAttribute("data-locale")).toBe("pl");
    expect(tag.getAttribute("data-debug")).toBe("true");
    expect(tag.nonce).toBe("n0nce");
    const src = new URL(tag.src);
    expect(src.origin + src.pathname).toBe("https://cdn.cookiepilot.io/cookiepilot.js");
    expect(src.searchParams.get("pl")).toBe("npm");
    expect(src.searchParams.get("sdk")).toBe(sdk.SDK_VERSION);
    // Params the widget itself reads from its URL must never be set by us.
    for (const p of ["cpkey", "apiKey", "key", "apiUrl", "locale", "debug"]) {
      expect(src.searchParams.has(p), p).toBe(false);
    }
  });

  it("uses cdnUrl and apiUrl when given", () => {
    sdk.loadCookiePilot({ siteKey: KEY, cdnUrl: "http://cdn.localhost/", apiUrl: "http://api.localhost" }).catch(() => {});
    const [tag] = widgetTags();
    expect(tag.src.startsWith("http://cdn.localhost/cookiepilot.js?")).toBe(true);
    expect(tag.getAttribute("data-api")).toBe("http://api.localhost");
  });

  it("is a singleton: three calls (StrictMode, HMR) add one tag and share one Promise", () => {
    const a = sdk.loadCookiePilot({ siteKey: KEY });
    const b = sdk.loadCookiePilot({ siteKey: KEY });
    const c = sdk.loadCookiePilot();
    for (const p of [a, b, c]) p.catch(() => {});
    expect(widgetTags()).toHaveLength(1);
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it("shares the loader across copies of the module (ESM + CJS, two bundles)", async () => {
    sdk.loadCookiePilot({ siteKey: KEY }).catch(() => {});
    vi.resetModules();
    const other: Sdk = await import("./index");
    other.loadCookiePilot({ siteKey: KEY }).catch(() => {});
    expect(widgetTags()).toHaveLength(1);
  });

  it.each([
    ["a panel snippet", `<script async src="https://cdn.cookiepilot.io/cookiepilot.js" data-cpkey="${KEY}"></script>`],
    ["a GTM-style tag without data-cpkey", `<script src="https://cdn.cookiepilot.io/cookiepilot.js?cpkey=${KEY}"></script>`],
  ])("adopts %s instead of adding a second tag", (_name, html) => {
    document.head.innerHTML = html;
    sdk.loadCookiePilot({ siteKey: KEY }).catch(() => {});
    expect(widgetTags()).toHaveLength(1);
  });

  it("adds nothing when the widget already runs", async () => {
    const w = installFakeWidget();
    w.finishInit();
    const api = await sdk.loadCookiePilot({ siteKey: KEY });
    expect(widgetTags()).toHaveLength(0);
    expect(api.version).toBe("0.1.0");
  });

  it("adds the tag when a key comes after a keyless call (child hook before Provider)", () => {
    sdk.loadCookiePilot().catch(() => {});
    expect(widgetTags()).toHaveLength(0);
    sdk.loadCookiePilot({ siteKey: KEY }).catch(() => {});
    expect(widgetTags()).toHaveLength(1);
  });

  it("rejects an invalid key without adding a script", async () => {
    await expect(sdk.loadCookiePilot({ siteKey: "cp_live_nope" })).rejects.toMatchObject({
      name: "CookiePilotLoadError",
      reason: "invalid-key",
    });
    expect(widgetTags()).toHaveLength(0);
    expect(sdk.getSnapshot().status).toBe("error");
  });
});

describe("loadCookiePilot: readiness", () => {
  it("waits for CookiePilot.ready, then resolves with the final consent", async () => {
    const loading = sdk.loadCookiePilot({ siteKey: KEY });
    // The widget read a cookie early …
    const w = installFakeWidget({ consent: { necessary: true, analytics: true, marketing: false, preferences: false, v: 1 } });
    let resolved = false;
    loading.then(() => (resolved = true));
    await new Promise((r) => setTimeout(r, 120));
    expect(resolved).toBe(false);
    // … and the config bumped the policy version: the decision is gone.
    w.consent = null;
    w.finishInit();
    const api = await loading;
    expect(api.getConsent()).toBeNull();
    expect(sdk.getSnapshot()).toEqual({ status: "ready", consent: null });
  });

  it("works with an older widget that has no `ready`", async () => {
    const loading = sdk.loadCookiePilot({ siteKey: KEY });
    installFakeWidget({ withReady: false, consent: { necessary: true, analytics: false, marketing: true, preferences: false } });
    const api = await loading;
    expect(api.hasConsent("marketing")).toBe(true);
    expect(api.hasConsent("analytics")).toBe(false);
  });

  it("rejects with reason timeout when the widget never runs (ad blocker), and may retry", async () => {
    vi.useFakeTimers();
    const loading = sdk.loadCookiePilot({ siteKey: KEY, timeoutMs: 1000 });
    const check = expect(loading).rejects.toMatchObject({ reason: "timeout" });
    await vi.advanceTimersByTimeAsync(1001);
    await check;
    expect(sdk.getSnapshot().status).toBe("error");
    vi.useRealTimers();
    // A later call starts over instead of returning the failed Promise.
    const again = sdk.loadCookiePilot({ siteKey: KEY });
    expect(again).not.toBe(loading);
    const w = installFakeWidget();
    w.finishInit();
    await expect(again).resolves.toBeTruthy();
  });

  it("rejects with reason script-error when the script fails to load", async () => {
    const loading = sdk.loadCookiePilot({ siteKey: KEY });
    widgetTags()[0].dispatchEvent(new Event("error"));
    await expect(loading).rejects.toMatchObject({ reason: "script-error" });
  });

  it("does not wait forever for a tag that never runs init() (no key)", async () => {
    vi.useFakeTimers();
    const loading = sdk.loadCookiePilot({ timeoutMs: 500 });
    installFakeWidget(); // ready never settles
    await vi.advanceTimersByTimeAsync(600);
    await expect(loading).resolves.toBeTruthy();
  });
});

describe("synchronous API", () => {
  it("reads no consent and does nothing before the widget runs", () => {
    expect(sdk.getConsent()).toBeNull();
    expect(sdk.hasConsent("analytics")).toBe(false);
    expect(sdk.hasConsent("necessary")).toBe(true);
    expect(() => {
      sdk.acceptAll();
      sdk.rejectAll();
      sdk.updateConsent({ analytics: true });
      sdk.showSettings();
      sdk.showMyConsent();
    }).not.toThrow();
  });

  it("forwards actions to the widget and normalizes its consent", () => {
    const w = installFakeWidget({ consent: { necessary: false, analytics: true, marketing: "yes", v: 3 } });
    expect(sdk.getConsent()).toEqual({ necessary: true, analytics: true, marketing: false, preferences: false });
    sdk.showSettings();
    sdk.hideSettings();
    sdk.showMyConsent();
    sdk.hideMyConsent();
    sdk.updateConsent({ preferences: true });
    sdk.rejectAll();
    expect(w.calls).toEqual([
      "showSettings",
      "hideSettings",
      "showMyConsent",
      "hideMyConsent",
      'updateConsent:{"preferences":true}',
      "rejectAll",
    ]);
  });
});

describe("onConsentChange", () => {
  it("reports each change with interactive, and stops after unsubscribe", () => {
    const w = installFakeWidget();
    const seen: unknown[] = [];
    const off = sdk.onConsentChange((c) => seen.push(c));
    // A returning visitor's replayed decision: not interactive.
    window.dispatchEvent(
      new CustomEvent("cookiepilot:consent", { detail: { necessary: true, analytics: true, marketing: false, preferences: false } }),
    );
    w.acceptAll();
    off();
    w.rejectAll();
    expect(seen).toEqual([
      { consent: { necessary: true, analytics: true, marketing: false, preferences: false }, interactive: false },
      { consent: { necessary: true, analytics: true, marketing: true, preferences: true }, interactive: true },
    ]);
  });

  it("keeps the snapshot current for UI bindings", () => {
    const w = installFakeWidget();
    const changes = vi.fn();
    sdk.subscribe(changes);
    w.updateConsent({ analytics: true });
    expect(changes).toHaveBeenCalled();
    expect(sdk.getSnapshot().consent).toMatchObject({ analytics: true });
  });
});
