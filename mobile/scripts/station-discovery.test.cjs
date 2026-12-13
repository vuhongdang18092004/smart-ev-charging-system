const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, '../src/features', relative);
  const source = new Module(filename, module);
  source.require = (id) => mocks[id] ?? require(id);
  source._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, filename);
  return source.exports;
}

function setup(list = () => assert.fail('unexpected API call'), queryResult = {}) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const helpers = load('maps/hooks/useViewportStations.ts', {
    '../utils/distanceKm': load('maps/utils/distanceKm.ts'),
    react: { useMemo: (fn) => fn(), useState: () => [], useEffect: () => {} },
    '@tanstack/react-query': { useQueryClient: () => cache, useQuery: (options) => ({ options, ...queryResult }) },
    '@/src/features/stations/services/stationService': { stationService: { list } },
    '@/src/features/stations/utils/stationLocation': {
      hasStationCoordinates: ({ lat, lng }) => Number.isFinite(lat) && Math.abs(lat) <= 90
        && Number.isFinite(lng) && Math.abs(lng) <= 180,
    },
  });
  return { ...helpers, cache };
}

const viewport = { latitude: 21, longitude: 106, latitudeDelta: 0.1, longitudeDelta: 0.1 };
const inside = { id: 'inside', lat: 21, lng: 106 };
const buffered = { id: 'buffered', lat: 21.07, lng: 106 };
const next = { ...viewport, latitude: 21.17 };

test('VietMap uses longitude first and the list clips to the actual visible bounds', () => {
  const { cameraBounds, viewportRegion, sameRegion } = load('maps/utils/mapRegion.ts');
  const { ne, sw } = cameraBounds({ ...viewport, longitudeDelta: 0.2 });
  assert.deepEqual(ne, [106.1, 21.05]);
  assert.deepEqual(sw, [105.9, 20.95]);
  const region = viewportRegion([ne, sw]);
  assert.ok(sameRegion(region, { ...viewport, longitudeDelta: 0.2 }));
  assert.deepEqual(setup().visibleStations([inside, buffered], region), [inside]);
  assert.ok(sameRegion(region, { ...region, latitude: region.latitude + 1e-8 }));
  assert.ok(!sameRegion(region, { ...region, longitudeDelta: 0.1 }));
});

test('VietMap ignores invalid frames and distinguishes dateline crossings from world zoom', () => {
  const { viewportRegion } = load('maps/utils/mapRegion.ts');
  for (const bounds of [undefined, [], [[106, 21]], [[106, 21], [106, 21]], [[NaN, 21], [105, 20]]]) {
    assert.equal(viewportRegion(bounds), undefined);
  }
  const crossing = viewportRegion([[-179.9, 21.1], [179.9, 20.9]]);
  assert.equal(crossing.longitude, -180);
  assert.ok(Math.abs(crossing.longitudeDelta - 0.2) < 1e-6);
  assert.ok(setup().isTooWide(viewportRegion([[180, 80], [-180, -80]])));
});

test('loads every page with the same abort signal, deduplicates, and clips only the visible list', async () => {
  const signal = new AbortController().signal;
  const calls = [];
  const h = setup(async (actualSignal, params, criteria) => {
    assert.equal(actualSignal, signal);
    calls.push(params.page);
    assert.ok(criteria.north > buffered.lat);
    assert.deepEqual(criteria.statuses, ['open', 'maintenance']);
    assert.deepEqual(criteria.vehicle_categories, ['OTHER_EV', 'VINFAST']);
    assert.deepEqual(criteria.power_categories, ['AC', 'DC_ABOVE_180']);
    assert.equal(criteria.always_open, true);
    return { total_pages: 2, content: params.page === 0 ? [inside, buffered] : [inside] };
  });
  const coverage = h.bufferedCoverage(viewport);
  const filters = { ...h.defaultFilters, open: true, maintenance: true, always: true,
    vehicles: ['VINFAST', 'OTHER_EV'], powers: ['DC_ABOVE_180', 'AC'] };
  const map = h.useViewportStations({ region: viewport, coverage, filters }).options;
  const list = h.useViewportStations({ region: { ...viewport }, coverage, filters: {
    ...filters, powers: ['AC', 'DC_ABOVE_180'],
  } }).options;
  assert.deepEqual(map.queryKey, list.queryKey);
  const stations = await map.queryFn({ signal });
  assert.deepEqual(calls, [0, 1]);
  assert.deepEqual(stations, [inside, buffered]);
  assert.deepEqual(h.visibleStations(stations, viewport), [inside]);
});

test('same-filter fresh coverage can be reused and large viewports are excluded', () => {
  const h = setup();
  const coverage = h.bufferedCoverage(viewport);
  const smallPan = { ...viewport, latitude: 21.02 };
  const options = h.useViewportStations({ region: viewport, coverage, filters: h.defaultFilters }).options;
  assert.equal(h.covers(coverage, smallPan), true);
  assert.equal(h.covers(coverage, next), false);
  h.cache.setQueryData(options.queryKey, [inside]);
  assert.deepEqual(h.chooseCoverage(h.cache, smallPan, h.defaultFilters), coverage);
  assert.notDeepEqual(h.chooseCoverage(h.cache, smallPan, { ...h.defaultFilters, always: true }), coverage);
  const tooWide = { ...viewport, latitudeDelta: 12 };
  assert.equal(h.useViewportStations({ region: tooWide, coverage: tooWide, filters: h.defaultFilters }).options.enabled, false);
  const crossing = { ...viewport, longitude: 179.99 };
  assert.equal(h.visibleStations([{ ...inside, lng: -179.99 }], crossing).length, 1);
});

test('map and list share one in-flight request and a small pan reuses the completed request', async () => {
  let calls = 0;
  let resolve;
  const h = setup(() => { calls++; return new Promise((done) => { resolve = done; }); });
  const filters = h.defaultFilters;
  const coverage = h.bufferedCoverage(viewport);
  const options = h.useViewportStations({ region: viewport, coverage, filters }).options;
  const map = h.cache.fetchQuery(options);
  const list = h.cache.fetchQuery(options);
  assert.equal(calls, 1);
  resolve({ total_pages: 1, content: [inside] });
  assert.deepEqual(await Promise.all([map, list]), [[inside], [inside]]);
  const region = { ...viewport, latitude: 21.01 };
  const reused = h.chooseCoverage(h.cache, region, filters);
  await h.cache.fetchQuery(h.useViewportStations({ region, coverage: reused, filters }).options);
  assert.equal(calls, 1);
  h.cache.clear();
});

test('TanStack observers retain markers with 500, 1000 and 2000 ms delays and replace them on success', async () => {
  for (const delay of [500, 1000, 2000]) {
    let resolve;
    const h = setup(() => new Promise((done) => { resolve = done; }));
    const options = (region, filters = h.defaultFilters) => h.useViewportStations({
      region, coverage: h.bufferedCoverage(region), filters,
    }).options;
    h.cache.setQueryData(options(viewport).queryKey, [inside]);
    const observer = new QueryObserver(h.cache, options(viewport));
    const unsub = observer.subscribe(() => {});
    observer.setOptions(options(next));
    assert.deepEqual(observer.getCurrentResult().data, [inside]);
    assert.equal(observer.getCurrentResult().isPlaceholderData, true);
    const complete = observer.refetch({ cancelRefetch: false });
    await new Promise((done) => setTimeout(done, delay));
    assert.equal(observer.getCurrentResult().data[0].id, inside.id);
    resolve({ total_pages: 0, content: [] });
    assert.deepEqual((await complete).data, []);
    unsub();
    h.cache.clear();
  }
});

test('outdated request is aborted and changing filters does not show unfiltered markers', async () => {
  const signals = [];
  const h = setup((signal) => {
    signals.push(signal);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const options = (region, filters = h.defaultFilters) => h.useViewportStations({
    region, coverage: h.bufferedCoverage(region), filters,
  }).options;
  h.cache.setQueryData(options(viewport).queryKey, [inside]);
  const observer = new QueryObserver(h.cache, options(viewport));
  const unsubscribe = observer.subscribe(() => {});
  observer.setOptions(options(next));
  assert.deepEqual(observer.getCurrentResult().data, [inside]);
  observer.setOptions(options(next, { ...h.defaultFilters, powers: ['AC'] }));
  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true);
  assert.equal(observer.getCurrentResult().data, undefined);
  unsubscribe();
  h.cache.clear();
});

test('a failed background query keeps its latest complete data and exposes the error', () => {
  const h = setup(undefined, { isError: true });
  const scope = { region: viewport, coverage: h.bufferedCoverage(viewport), filters: h.defaultFilters };
  h.cache.setQueryData(h.useViewportStations(scope).options.queryKey, [inside]);
  const failed = h.useViewportStations({ ...scope, region: next, coverage: h.bufferedCoverage(next) });
  assert.equal(failed.isError, true);
  assert.equal(failed.hasLoaded, true);
  assert.deepEqual(failed.stations, [inside]);
  assert.deepEqual(failed.visible, []);
});

test('distance, price and max-power sorts are deterministic and preserve actual VND', () => {
  const h = setup();
  const { sortStations } = load('maps/utils/discoveryList.ts', { '../hooks/useViewportStations': h });
  const currency = load('../lib/formatVnd.ts');
  const { formatStationPrice } = load('stations/utils/stationPrice.ts', { '@/src/lib/formatVnd': currency });
  const rows = [
    { ...inside, name: 'Z', max_power_kw: null, price_per_kwh: null },
    { ...buffered, name: 'B', max_power_kw: 120, price_per_kwh: 3900 },
    { ...inside, id: 'third', lng: 105.9, name: 'A', max_power_kw: 120, price_per_kwh: 3.86 },
  ];
  const ids = (sort, gps) => sortStations(rows, sort, gps).map(({ station }) => station.id);
  assert.deepEqual(ids('distance', [106, 21]), ['inside', 'buffered', 'third']);
  assert.deepEqual(ids('distance'), ['third', 'buffered', 'inside']);
  assert.deepEqual(ids('price'), ['third', 'buffered', 'inside']);
  assert.deepEqual(ids('power'), ['third', 'buffered', 'inside']);
  assert.equal(formatStationPrice(3900), '3,900 VNĐ/kWh');
  assert.equal(formatStationPrice(9900), '9,900 VNĐ/kWh');
  assert.equal(formatStationPrice(3.86), '3.86 VNĐ/kWh');
  assert.equal(currency.formatVnd(401097), '401,097 VNĐ');
});
