import { act, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeWidget, KEY, resetPage, widgetTags } from "./test-utils";

type ReactSdk = typeof import("./react");
let lib: ReactSdk;

beforeEach(async () => {
  resetPage();
  vi.resetModules();
  lib = await import("./react");
});

afterEach(() => {
  vi.restoreAllMocks();
});

function Status() {
  const { status, consent, hasConsent } = lib.useConsent();
  return (
    <p data-testid="status">
      {status}|{consent ? "decided" : "none"}|{hasConsent("analytics") ? "analytics" : "no-analytics"}
    </p>
  );
}

const ready = () => screen.findByText(/^ready\|/);

describe("CookiePilotProvider + useConsent", () => {
  it("adds one script under StrictMode (double effects) and becomes ready", async () => {
    render(
      <StrictMode>
        <lib.CookiePilotProvider siteKey={KEY}>
          <Status />
          <Status />
        </lib.CookiePilotProvider>
      </StrictMode>,
    );
    expect(screen.getAllByTestId("status")[0].textContent).toBe("loading|none|no-analytics");
    expect(widgetTags()).toHaveLength(1);
    const w = installFakeWidget();
    act(() => w.finishInit());
    await screen.findAllByText(/^ready\|/);
    expect(screen.getAllByTestId("status").map((e) => e.textContent)).toEqual([
      "ready|none|no-analytics",
      "ready|none|no-analytics",
    ]);
  });

  it("re-renders on a decision, without a reload", async () => {
    render(
      <lib.CookiePilotProvider siteKey={KEY}>
        <Status />
      </lib.CookiePilotProvider>,
    );
    const w = installFakeWidget();
    act(() => w.finishInit());
    await ready();
    act(() => w.acceptAll());
    expect(screen.getByTestId("status").textContent).toBe("ready|decided|analytics");
    act(() => w.updateConsent({ analytics: false }));
    expect(screen.getByTestId("status").textContent).toBe("ready|decided|no-analytics");
  });

  it("the Provider's key wins although child effects run first", () => {
    render(
      <lib.CookiePilotProvider siteKey={KEY}>
        <Status />
      </lib.CookiePilotProvider>,
    );
    expect(widgetTags()[0]?.getAttribute("data-cpkey")).toBe(KEY);
  });

  it("works without a Provider by adopting a tag already on the page", async () => {
    document.head.innerHTML = `<script async src="https://cdn.cookiepilot.io/cookiepilot.js" data-cpkey="${KEY}"></script>`;
    render(<Status />);
    const w = installFakeWidget({ consent: { necessary: true, analytics: true, marketing: false, preferences: false } });
    act(() => w.finishInit());
    await ready();
    expect(screen.getByTestId("status").textContent).toBe("ready|decided|analytics");
    expect(widgetTags()).toHaveLength(1);
  });

  it("reports an invalid key as status error", async () => {
    render(
      <lib.CookiePilotProvider siteKey="cp_live_bad">
        <Status />
      </lib.CookiePilotProvider>,
    );
    await screen.findByText(/^error\|/);
    expect(widgetTags()).toHaveLength(0);
  });

  it("actions from the hook reach the widget", async () => {
    const w = installFakeWidget();
    w.finishInit();
    function Buttons() {
      const { showSettings, rejectAll } = lib.useConsent();
      return (
        <>
          <button onClick={showSettings}>settings</button>
          <button onClick={rejectAll}>reject</button>
        </>
      );
    }
    render(<Buttons />);
    act(() => screen.getByText("settings").click());
    act(() => screen.getByText("reject").click());
    expect(w.calls).toEqual(["showSettings", "rejectAll"]);
  });
});

describe("ConsentGate", () => {
  it("shows the fallback until the category is allowed, then the children", async () => {
    render(
      <lib.CookiePilotProvider siteKey={KEY}>
        <lib.ConsentGate category="marketing" fallback={<span>placeholder</span>}>
          <span>pixel</span>
        </lib.ConsentGate>
      </lib.CookiePilotProvider>,
    );
    expect(screen.getByText("placeholder")).toBeTruthy();
    const w = installFakeWidget();
    act(() => w.finishInit());
    act(() => w.updateConsent({ marketing: true }));
    expect(await screen.findByText("pixel")).toBeTruthy();
    expect(screen.queryByText("placeholder")).toBeNull();
    act(() => w.rejectAll());
    expect(screen.getByText("placeholder")).toBeTruthy();
  });
});

describe("hydration", () => {
  it("server HTML hydrates without a mismatch, also for a returning visitor", async () => {
    const tree = (
      <lib.CookiePilotProvider siteKey={KEY}>
        <Status />
        <lib.ConsentGate category="analytics" fallback={<span>fallback</span>}>
          <span>chart</span>
        </lib.ConsentGate>
      </lib.CookiePilotProvider>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(tree);
    document.body.appendChild(container);
    // The widget already restored a decision before React hydrates.
    installFakeWidget({ consent: { necessary: true, analytics: true, marketing: false, preferences: false } });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, tree, { onRecoverableError: (e) => recoverable.push(e) });
    });
    expect(recoverable).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });
});
