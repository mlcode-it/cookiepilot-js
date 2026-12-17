// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

// A server (Next, Remix, Node SSR): no window, no document. Importing any
// entry point must not touch them, and every function must be harmless.
describe("on a server", () => {
  it("has no window", () => {
    expect(typeof window).toBe("undefined");
  });

  it("core: imports cleanly, reads no consent, does nothing", async () => {
    const sdk = await import("./index");
    expect(sdk.getConsent()).toBeNull();
    expect(sdk.hasConsent("analytics")).toBe(false);
    expect(sdk.hasConsent("necessary")).toBe(true);
    expect(() => {
      sdk.acceptAll();
      sdk.rejectAll();
      sdk.updateConsent({ marketing: true });
      sdk.showSettings();
      sdk.showMyConsent();
    }).not.toThrow();
    const off = sdk.onConsentChange(() => {});
    expect(off).toBeTypeOf("function");
    off();
    await expect(sdk.loadCookiePilot({ siteKey: "cp_live_0123456789abcdef0123456789abcdef" })).rejects.toMatchObject({
      reason: "ssr",
    });
  });

  it("react: renders the loading state and the gate's fallback", async () => {
    const { CookiePilotProvider, ConsentGate, useConsent } = await import("./react");
    function Status() {
      const { status, consent } = useConsent();
      return createElement("i", null, `${status}:${consent === null}`);
    }
    const html = renderToString(
      createElement(
        CookiePilotProvider,
        { siteKey: "cp_live_0123456789abcdef0123456789abcdef" },
        createElement(Status),
        createElement(ConsentGate, { category: "marketing", fallback: "no-ads" }, "ads"),
      ),
    );
    expect(html).toContain("loading:true");
    expect(html).toContain("no-ads");
    expect(html).not.toContain(">ads<");
  });
});
