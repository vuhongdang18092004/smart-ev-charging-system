const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname,
  '../src/features/trips/utils/savedTripDirections.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const exportsObject = {};
new Function('exports', source)(exportsObject);
const { savedTripDirections, savedTripStationId, openSavedTripDirections } = exportsObject;
const origin = { latitude: 10, longitude: 106 };
const destination = { latitude: 11, longitude: 107 };
const stops = count => Array.from({ length: count }, (_, i) => ({
  sequence: i + 1, latitude: 10.1 + i / 10, longitude: 106.1 + i / 10,
}));

test('builds ordered driving URLs for zero, one and multiple stops', () => {
  for (const count of [0, 1, 2, 3]) {
    const points = stops(count);
    const segments = savedTripDirections(origin, points, destination, true);
    assert.equal(segments.length, 1);
    const params = new URL(segments[0].url).searchParams;
    assert.equal(params.get('api'), '1');
    assert.equal(params.get('travelmode'), 'driving');
    assert.equal(params.get('origin'), '10,106');
    assert.equal(params.get('destination'), '11,107');
    assert.equal(params.get('waypoints'), count ? points.map(p => p.latitude + ',' + p.longitude).join('|') : null);
  }
});

test('splits long trips into contiguous segments without dropping stops', () => {
  const segments = savedTripDirections(origin, stops(8), destination, true);
  assert.deepEqual(segments.map(({ from, to }) => [from, to]), [[0, 4], [4, 8], [8, 9]]);
  for (let i = 1; i < segments.length; i++) {
    assert.equal(new URL(segments[i - 1].url).searchParams.get('destination'),
      new URL(segments[i].url).searchParams.get('origin'));
  }
});

test('encodes Vietnamese addresses and rejects incomplete or ambiguous routes', () => {
  const segments = savedTripDirections({ address: 'Hà Nội & phố A' },
    [{ sequence: 1, address: 'Trạm Đà Nẵng #1' }], { address: 'TP Hồ Chí Minh' }, true);
  const params = new URL(segments[0].url).searchParams;
  assert.equal(params.get('origin'), 'Hà Nội & phố A');
  assert.equal(params.get('waypoints'), 'Trạm Đà Nẵng #1');
  assert.equal(savedTripDirections(origin, [{ sequence: 1 }], destination, true), undefined);
  assert.equal(savedTripDirections(origin, [{ sequence: 1, address: 'A|B' }], destination, true), undefined);
  assert.equal(savedTripDirections({}, [], destination, true), undefined);
  assert.equal(savedTripDirections(origin, stops(2), destination, false), undefined);
  assert.equal(savedTripDirections(origin, [{ sequence: 2, ...origin }], destination, true), undefined);
  assert.equal(savedTripDirections({ address: 'x'.repeat(2100) }, [], destination, true), undefined);
});

test('station links require an ID and URL opening failures are reported', async () => {
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';
  assert.equal(savedTripStationId(a), a);
  assert.equal(savedTripStationId(b), b);
  assert.equal(savedTripStationId(null), undefined);
  assert.equal(savedTripStationId('station name'), undefined);
  assert.equal(await openSavedTripDirections('url', async () => { throw new Error('unavailable'); }), false);
  assert.equal(await openSavedTripDirections('url', async () => {}), true);
});
