// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STUB_INLINE_CODE } from "./stub-inline.js";

// In the monorepo the widget's stub is the source of truth; in the public
// mirror (no packages/cmp-script) there is nothing to compare with.
const SOURCE = fileURLToPath(new URL("../../cmp-script/src/stub-inline.js", import.meta.url));

describe.skipIf(!existsSync(SOURCE))("stub-inline.js copy", () => {
  it("is identical to packages/cmp-script/src/stub-inline.js (run scripts/sync-stub.mjs)", async () => {
    const source = (await import(/* @vite-ignore */ SOURCE)) as { STUB_INLINE_CODE: string };
    expect(STUB_INLINE_CODE).toBe(source.STUB_INLINE_CODE);
    expect(readFileSync(new URL("./stub-inline.js", import.meta.url), "utf8")).toContain(
      readFileSync(SOURCE, "utf8"),
    );
  });
});
