import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module from "node:module";
import { test } from "node:test";
import ts from "typescript";

const filename = path.resolve(import.meta.dirname, "../src/app/api/bff/[...path]/route.ts");
function route(role, origin = true) {
  const calls = [];
  const source = new Module(filename);
  source.require = (id) => {
    assert.equal(id, "@/lib/server/web-session");
    return {
      allowedOrigin: () => origin,
      webCookies: async () => ({ access: "fixture" }),
      currentWebUser: async () => ({ user: { role } }),
      failure: (status, code) => ({ status, code }),
      backend: async (name, options) => { calls.push([name, options]); return { status: 200 }; },
      upstreamJson: async () => ({ success: true }),
      browserJson: (body, status) => ({ body, status }),
    };
  };
  source._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
  return { ...source.exports, calls };
}
function request(method) {
  return { method, headers: new Headers({ "Content-Type": "application/json" }),
    nextUrl: { search: method === "GET" ? "?page=0" : "" }, text: async () => '{"vip_price_vnd":10000}' };
}
function params(pathname) { return { params: Promise.resolve({ path: pathname.split("/") }) }; }

test("ADMIN can list transactions and patch VIP price via BFF", async () => {
  const bff = route("admin");
  assert.equal((await bff.GET(request("GET"), params("admin/payments"))).status, 200);
  assert.equal((await bff.PATCH(request("PATCH"), params("admin/membership/config"))).status, 200);
  assert.equal(bff.calls[0][0], "/admin/payments?page=0");
  assert.equal(bff.calls[1][1].body, '{"vip_price_vnd":10000}');
});

test("OPERATOR and invalid origin cannot reach VIP admin upstream", async () => {
  const operator = route("operator");
  const crossOrigin = route("admin", false);
  assert.equal((await operator.GET(request("GET"), params("admin/payments"))).status, 403);
  assert.equal((await operator.PATCH(request("PATCH"), params("admin/membership/config"))).status, 403);
  assert.equal((await crossOrigin.PATCH(request("PATCH"), params("admin/membership/config"))).status, 403);
  assert.equal(operator.calls.length + crossOrigin.calls.length, 0);
});
