const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { z } = require('zod');

function load(file, resolve) {
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', source)(exports, resolve);
  return exports;
}
const api = load('src/lib/api/apiError.ts', () => ({ AUTH_COPY: { unavailable: 'Unavailable' } }));
const errors = load('src/features/trips/utils/savedTripDetailError.ts',
  name => name === 'zod' ? require('zod') : api);

test('classifies actual HTTP and network errors without inventing status', () => {
  for (const [status, kind] of [[404, 'not-found'], [409, 'conflict'], [500, 'server'], [503, 'server'], [403, 'unexpected']]) {
    assert.equal(errors.savedTripDetailErrorKind(new api.ApiError(status, undefined, 'http')), kind);
  }
  for (const kind of ['network', 'timeout']) {
    assert.equal(errors.savedTripDetailErrorKind(new api.ApiError(undefined, undefined, kind)), 'network');
  }
  assert.equal(errors.savedTripDetailErrorKind(new Error('unknown')), 'unexpected');
});

test('classifies invalid DTO and mismatched response as validation errors', () => {
  const invalid = z.object({ id: z.string() }).safeParse({});
  assert.equal(errors.savedTripDetailErrorKind(invalid.error), 'response-validation');
  assert.equal(errors.savedTripDetailErrorKind(new errors.SavedTripDataError()), 'response-validation');
});
