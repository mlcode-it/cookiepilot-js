// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { STUB_INLINE_CODE } from "./stub-inline.js";
import { CookiePilotHead, CookiePilotScript } from "./next";
import { KEY } from "./test-utils";

describe("CookiePilotHead", () => {
  it("inlines exactly the widget's own stub (single source in cmp-script)", () => {
    const html = renderToStaticMarkup(<CookiePilotHead nonce="abc" />);
    expect(html).toBe(`<script id="cookiepilot-stub" nonce="abc">${STUB_INLINE_CODE}</script>`);
  });

  it("sets Google Consent Mode defaults to denied when run", () => {
    const sandbox: Record<string, unknown> = { document: { cookie: "" } };
    sandbox.window = sandbox;
    new Function("window", "document", STUB_INLINE_CODE)(sandbox, sandbox.document);
    const dl = sandbox.dataLayer as unknown[][];
    const def = Array.from(dl.find((e) => e[0] === "consent" && e[1] === "default") ?? []);
    expect(def[2]).toMatchObject({ analytics_storage: "denied", ad_storage: "denied" });
  });
});

describe("CookiePilotScript", () => {
  it("renders the async widget tag with data-platform=npm", () => {
    const html = renderToStaticMarkup(<CookiePilotScript siteKey={KEY} locale="de" />);
    expect(html).toMatch(/^<script async="" src="https:\/\/cdn\.cookiepilot\.io\/cookiepilot\.js\?pl=npm&amp;sdk=[^"]+" data-cpkey="cp_live_[0-9a-f]{32}" data-platform="npm" data-locale="de"><\/script>$/);
  });

  it("renders nothing (and says why) for an invalid key", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(renderToStaticMarkup(<CookiePilotScript siteKey="cp_live_x" />)).toBe("");
    expect(error).toHaveBeenCalledOnce();
  });
});
