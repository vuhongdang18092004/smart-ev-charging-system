const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const filename = path.join(__dirname, '../src/features/maps/utils/operatorMarkerLogo.ts');
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObject = {};
new Function('exports', compiled)(exportsObject);
const { operatorMarkerLogoUrl } = exportsObject;

test('accepts remote logos including transparent PNG URLs', () => {
  assert.equal(operatorMarkerLogoUrl(' https://example.com/logo.png '), 'https://example.com/logo.png');
  assert.equal(operatorMarkerLogoUrl('http://example.com/logo.jpg'), 'http://example.com/logo.jpg');
});

test('missing and malformed URLs use the default marker', () => {
  for (const value of [null, undefined, '', '  ', 'invalid', 'file:///logo.png', 'https://']) {
    assert.equal(operatorMarkerLogoUrl(value), undefined);
  }
});
