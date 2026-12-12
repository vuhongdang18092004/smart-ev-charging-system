const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');
const { create } = require('qrcode');

const filename = path.resolve(__dirname, '../src/features/membership/payment-state.ts');
const source = new Module(filename, module);
source._compile(ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, filename);

const { checkoutLink, fulfilled, pollable, qrBytes } = source.exports;

test('only a PAID order with fulfillment timestamp is a VIP success', () => {
  for (const status of ['CREATING', 'PENDING', 'EXPIRED', 'FAILED', 'CANCELLED', 'REVIEW_REQUIRED']) {
    assert.equal(fulfilled({ status, fulfilled_at: '2026-12-03T00:00:00Z' }), false);
  }
  assert.equal(fulfilled({ status: 'PAID' }), false);
  assert.equal(fulfilled({ status: 'PAID', fulfilled_at: '2026-12-03T00:00:00Z' }), true);
});

test('polls only while order processing may still finish', () => {
  for (const status of ['CREATING', 'PENDING', 'PAID']) assert.equal(pollable({ status }), true);
  for (const status of ['EXPIRED', 'FAILED', 'CANCELLED', 'REVIEW_REQUIRED']) assert.equal(pollable({ status }), false);
  assert.equal(pollable({ status: 'PAID', fulfilled_at: 'now' }), false);
});

test('restricts checkout navigation to HTTPS PayOS and encodes QR data locally', () => {
  assert.equal(checkoutLink('https://pay.payos.vn/web/test'), 'https://pay.payos.vn/web/test');
  for (const url of ['http://pay.payos.vn', 'https://pay.payos.vn.invalid', 'https://user@pay.payos.vn', 'javascript:alert(1)']) {
    assert.equal(checkoutLink(url), undefined);
  }
  const payload = '0002010102125802VN5908TESTONLY6304ABCD';
  const { modules, segments } = create([{ data: qrBytes(payload), mode: 'byte' }], { errorCorrectionLevel: 'M' });
  assert.ok(modules.size >= 21);
  assert.equal(Buffer.from(segments[0].data).toString('utf8'), payload);
});

test('transfer details expose exact selectable values and omit missing bank fields', () => {
  const component = path.resolve(__dirname, '../src/features/membership/components/TransferDetails.tsx');
  const view = new Module(component, module);
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, ...props };
  const currencyFile = path.resolve(__dirname, '../src/lib/formatVnd.ts');
  const currency = new Module(currencyFile, module);
  currency._compile(ts.transpileModule(readFileSync(currencyFile, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, currencyFile);
  view.require = (id) => {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id === 'react-native') return { View: 'View' };
    if (id === '@/components/themed-text') return { ThemedText: 'Text' };
    if (id === '@/src/lib/formatVnd') return currency.exports;
    assert.equal(id, '../constants');
    return { TRANSFER_COPY: {} };
  };
  view._compile(ts.transpileModule(readFileSync(component, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, component);
  const order = { amount_vnd: 10000, description: 'VIP001', bank_bin: '970422',
    account_number: '001234', account_name: 'Fixture recipient' };
  const fields = (payment) => view.exports.TransferDetails({ order: payment }).children
    .filter((child) => child?.type === 'View').map((child) => child.children[1]);
  assert.deepEqual(fields(order).map((field) => field.children),
    ['970422', '001234', 'Fixture recipient', '10,000 VNĐ', 'VIP001']);
  assert.deepEqual(fields(order).filter((field) => field.selectable).map((field) => field.children),
    ['001234', '10,000 VNĐ', 'VIP001']);
  assert.deepEqual(fields({ amount_vnd: 10000, description: 'VIP001' }).map((field) => field.children),
    ['10,000 VNĐ', 'VIP001']);
});
