const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');

function loadDiscovery(list) {
  const filename = path.resolve(__dirname, '../src/features/maps/hooks/useViewportStations.ts');
  const source = new Module(filename, module);
  const mocks = {
    '@tanstack/react-query': { useQuery: (options) => options },
    '@/src/features/stations/services/stationService': { stationService: { list } },
    '@/src/features/stations/utils/stationLocation': {
      hasStationCoordinates: ({ lat, lng }) => Number.isFinite(lat) && Number.isFinite(lng)
        && Math.abs(lat) <= 90 && Math.abs(lng) <= 180,
    },
  };
  source.require = (id) => {
    assert.ok(Object.hasOwn(mocks, id), `Unexpected module ${id}`);
    return mocks[id];
  };
  source._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
  return source.exports;
}

test('discovery loads every page with cancellation, deduplicates and clips to viewport', async () => {
  const signal = new AbortController().signal;
  const calls = [];
  const first = { id: 'a', lat: 21, lng: 106, status: 'open', is_24_7: true };
  const second = { id: 'b', lat: 21.03, lng: 106.03, status: 'maintenance', is_24_7: false };
  const outside = { id: 'outside', lat: 21.06, lng: 106 };
  const { useViewportStations, defaultFilters } = loadDiscovery(async (actualSignal, params, criteria) => {
    assert.equal(actualSignal, signal);
    calls.push([params.page, params.sort]);
    assert.ok(criteria.radius_km > 7 && criteria.radius_km <= 50);
    return { total_pages: 2, content: params.page === 0 ? [first, outside] : [first, second] };
  });
  const region = { latitude: 21, longitude: 106, latitudeDelta: 0.1, longitudeDelta: 0.1 };
  const map = useViewportStations({ region, filters: defaultFilters });
  const list = useViewportStations({ region: { ...region }, filters: { open: true, maintenance: true, always: true } });
  assert.deepEqual(map.queryKey, list.queryKey);
  const result = await map.queryFn({ signal });
  assert.deepEqual(calls, [[0, 'id,asc'], [1, 'id,asc']]);
  assert.deepEqual(map.select(result), { totalInViewport: 2, stations: [first, second] });
  assert.deepEqual(list.select(result), { totalInViewport: 2, stations: [first] });
});

test('discovery disables requests for viewports larger than the API radius limit', () => {
  const { useViewportStations, defaultFilters, initialRegion } = loadDiscovery(() => assert.fail('must stay idle'));
  const query = useViewportStations({ region: { ...initialRegion, latitudeDelta: 12 }, filters: defaultFilters });
  assert.equal(query.enabled, false);
  assert.equal(query.tooWide, true);
});
