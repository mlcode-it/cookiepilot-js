// Size budget for the published entry points: what ends up in a customer's
// app bundle, i.e. the ESM build minified (their bundler minifies; we ship it
// readable) and gzipped at level 9. The loader must stay small (spec 5).
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { transform } from "esbuild";

const BUDGETS = {
  "dist/index.js": 2048,
  "dist/react.js": 1536,
  "dist/next.js": 2560,
};

let failed = false;
for (const [file, budget] of Object.entries(BUDGETS)) {
  const { code } = await transform(readFileSync(file, "utf8"), {
    minify: true,
    format: "esm",
    target: "es2019",
  });
  const gz = gzipSync(code, { level: 9 }).length;
  const ok = gz <= budget;
  failed ||= !ok;
  console.log(`${ok ? "OK  " : "FAIL"} ${file}: ${gz} B min+gzip (budget ${budget} B)`);
}
if (failed) {
  console.error("Size budget exceeded: trim the code or raise the budget deliberately (spec 5).");
  process.exit(1);
}
