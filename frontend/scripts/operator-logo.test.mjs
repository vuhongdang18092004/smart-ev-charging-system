import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../src");
const aliases = {
  "@/schemas/media": "schemas/media.ts",
  "@/constants/management": "constants/management.ts",
  "@/constants/station-media": "constants/station-media.ts",
  "@/lib/api-error": "lib/api-error.ts",
};
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const filename = path.join(root, file);
  const source = new Module(filename);
  source.require = id => {
    if (aliases[id]) return load(aliases[id]);
    if (id.startsWith("@/")) return {};
    return require(id);
  };
  source._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, filename);
  cache.set(file, source.exports);
  return source.exports;
}
const { readLogoChange } = load("components/features/operators/operator-logo-fields.tsx");
function form(mode, values = {}) {
  const data = new FormData();
  data.set("logo_action", mode);
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
test("unchanged and explicit removal remain distinct", () => {
  assert.deepEqual(readLogoChange(form("keep")), { kind: "keep" });
  assert.deepEqual(readLogoChange(form("remove")), { kind: "remove" });
});
test("URL accepts HTTP(S) and rejects invalid URLs or failed previews", () => {
  assert.deepEqual(readLogoChange(form("url", { logo_url: "https://example.test/logo.png" })),
    { kind: "url", url: "https://example.test/logo.png" });
  for (const values of [{ logo_url: "javascript:alert(1)" }, { logo_url: "bad" },
    { logo_url: "https://example.test/logo.png", logo_preview_failed: "true" }])
    assert.throws(() => readLogoChange(form("url", values)));
});
test("upload validates type, size and preview", () => {
  const file = new File(["image"], "logo.png", { type: "image/png" });
  assert.equal(readLogoChange(form("file", { logo_file: file })).kind, "file");
  for (const invalid of [new File(["x"], "a.txt", { type: "text/plain" }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], "a.png", { type: "image/png" })])
    assert.throws(() => readLogoChange(form("file", { logo_file: invalid })));
  assert.throws(() => readLogoChange(form("file", { logo_file: file, logo_preview_failed: "true" })));
});
