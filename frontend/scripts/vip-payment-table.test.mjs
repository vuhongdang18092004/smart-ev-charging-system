import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const resolveDependency = createRequire(import.meta.url);

function load(file, dependencies = {}) {
  const filename = path.resolve(import.meta.dirname, "../src", file);
  const source = new Module(filename);
  source.require = (id) => dependencies[id] ?? resolveDependency(id);
  source._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  return source.exports;
}

const constants = load("constants/vip.ts");
const currency = load("lib/format-vnd.ts");
const el = React.createElement;

test("renders Driver identity, all SMTP states and missing legacy details", () => {
  const statuses = ["NOT_REQUESTED", "PENDING", "SENT", "FAILED", "SKIPPED", null];
  const rows = statuses.map((status, index) => ({
    user_id: `user-${index}`,
    driver_name: index === 0 ? "Tài xế kiểm thử" : null,
    driver_email: index === 0 ? "driver@example.test" : null,
    confirmation_email_status: status,
    confirmation_email_sent_at: status === "SENT" ? "2026-12-03T00:00:00Z" : null,
    payment: { payment_id: `payment-${index}`, order_code: index, amount_vnd: 10000, status: "PAID" },
  }));
  const states = [1, "", { content: rows, total_pages: 2 }, false, 0, rows[0]];
  const { PaymentTable } = load("components/features/vip/payment-table.tsx", {
    react: { useState: () => [states.shift(), () => {}], useEffect() {} },
    "@/constants/vip": constants,
    "@/lib/format-vnd": currency,
    "@/schemas/vip": {},
    "@/services/vip-service": {},
    "@/components/features/management/section-heading": { SectionHeading: ({ title }) => el("h1", null, title) },
    "@/components/base/base-button": { BaseButton: ({ children }) => el("button", null, children) },
    "@/components/base/base-modal": { BaseModal: ({ children }) => el("aside", null, children) },
    "@/components/base/base-pagination": {
      BasePagination: ({ page, pageCount }) => el("p", null, `${page}/${pageCount}`),
    },
    "@/components/base/base-table": {
      BaseTable: ({ rows, columns }) => {
        const rendered = rows.map((row) => {
          const cells = columns.map((col) => el("span", { key: col.id }, col.render(row)));
          return el("div", { key: row.user_id }, cells);
        });
        return el("div", null, rendered);
      },
    },
  });
  const html = renderToStaticMarkup(el(PaymentTable));
  for (const expected of ["Tài xế kiểm thử", "driver@example.test", "—", "1/2", "10,000 VNĐ",
    ...Object.values(constants.EMAIL_STATUS_LABELS)]) assert.ok(html.includes(expected), expected);
});

test("payment list preserves Backend pagination and status filters", async () => {
  const requests = [];
  const { vipService } = load("services/vip-service.ts", {
    "@/constants/vip": constants,
    "@/lib/axios-client": { default: { get: async (url, options) => {
      requests.push([url, options.params]);
      return { data: { data: { content: [], total_pages: 2 } } };
    } } },
  });
  const { signal } = new AbortController();
  assert.equal((await vipService.payments(2, "PAID", signal)).total_pages, 2);
  await vipService.payments(1, "", signal);
  assert.deepEqual(requests, [
    ["/admin/payments", { page: 1, size: 20, status: "PAID" }],
    ["/admin/payments", { page: 0, size: 20, status: undefined }],
  ]);
});
