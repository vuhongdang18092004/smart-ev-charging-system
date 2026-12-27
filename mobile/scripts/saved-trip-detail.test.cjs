const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const filename = path.join(__dirname, '../src/features/trips/schemas/savedTripDetail.ts');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObject = {};
new Function('exports', 'require', source)(exportsObject, require);
const { savedTripDetailSchema } = exportsObject;
const base = { id: 'trip', created_at: '2026-01-01T00:00:00Z',
  origin: { address: 'A', latitude: 10, longitude: 106 }, destination: { address: 'B' } };

test('restores trips with zero, one and multiple ordered stops', () => {
  for (const sequences of [[], [1], [3, 1, 2]]) {
    const result = savedTripDetailSchema.parse({ ...base, plan: { id: 'plan',
      geometry: [{ latitude: 10, longitude: 106 }],
      stops: sequences.map(sequence => ({ sequence, station_id: 'station-' + sequence })) } });
    assert.deepEqual(result.plan.stops.map(s => s.sequence), [...sequences].sort((a, b) => a - b));
    assert.equal(result.origin.address, 'A');
    assert.equal(result.destination.address, 'B');
  }
});

test('handles missing plan, invalid geometry and incomplete stop entries', () => {
  assert.equal(savedTripDetailSchema.parse({ ...base, plan: null }).plan, null);
  const result = savedTripDetailSchema.parse({ ...base, plan: { id: 'plan',
    geometry: [{ latitude: 999, longitude: 106 }],
    stops: [null, { sequence: 2, station_id: 's' }] } });
  assert.deepEqual(result.plan.geometry, []);
  assert.equal(result.plan.stops[0].sequence, 2);
});
