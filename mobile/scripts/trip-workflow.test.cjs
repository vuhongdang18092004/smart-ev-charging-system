const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');

const stored = new Map();
const calls = [];
const mocks = {
  '@react-native-async-storage/async-storage': {
    getItem: async (key) => stored.get(key),
    setItem: async (key, value) => { stored.set(key, value); },
  },
  '@/src/lib/api/axiosClient': {
    axiosClient: {
      post: async (url, body) => {
        calls.push([url, body]);
        if (url === '/v1/suggestions/stations') {
          return { status: 200, data: { success: true, data: {
            suggestion_id: '10000000-0000-4000-8000-000000000002',
            result: {
              mode: 'NEARBY',
              trip_summary: { initial_range_km: 100, direct_distance_km: null },
              stations: [], corridor_stations: [], polyline: [],
            },
          } } };
        }
        return { data: { data: { plan_id: 'preview', trip_id: 'trip' } } };
      },
    },
  },
};
const loaded = new Map();

function loadSource(filename) {
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const source = new Module(filename, require.main);
  loaded.set(filename, source);
  source.paths = module.paths;
  source.require = (id) => mocks[id] ?? (id.startsWith('@/') ? loadSource(path.resolve(__dirname, '..', id.slice(2) + '.ts'))
    : id.startsWith('.')
    ? loadSource(path.resolve(path.dirname(filename), id + '.ts'))
    : require(id));
  const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  source._compile(result.outputText, filename);
  return source.exports;
}

const trips = (...parts) => path.resolve(__dirname, '../src/features/trips', ...parts);
const { readTripDraft, saveTripDraft } = loadSource(trips('services/tripDraftStorage.ts'));
const { initialTripDraft } = loadSource(trips('schemas/tripDraftSchema.ts'));
const { toSuggestionInput } = loadSource(trips('utils/tripSuggestionInput.ts'));
const { SuggestionResponseError, tripWorkflowService } = loadSource(trips('services/tripWorkflowService.ts'));
const vehicleId = '10000000-0000-4000-8000-000000000001';
const draft = {
  ...initialTripDraft,
  vehicleId,
  origin: { input: 'Hà Nội', coordinates: { latitude: 21.03, longitude: 105.8 } },
  initialSoc: 40,
  reserveSoc: 20,
  searchRadiusKm: 15,
};

test('restores latest draft per driver and maps percentages and optional destination', async () => {
  assert.equal((await readTripDraft('driver-a')).initialSoc, 100);
  await Promise.all([saveTripDraft('driver-a', initialTripDraft), saveTripDraft('driver-a', draft)]);
  assert.equal((await readTripDraft('driver-b')).vehicleId, null);
  const input = toSuggestionInput(await readTripDraft('driver-a'));
  assert.deepEqual(input, {
    user_vehicle_id: vehicleId,
    origin: { latitude: 21.03, longitude: 105.8, address: 'Hà Nội' },
    destination: null,
    initial_soc: 0.4,
    target_soc: 0.85,
    reserve_soc: 0.2,
    search_radius_km: 15,
  });
  assert.throws(() => toSuggestionInput({ ...draft, destination: { input: 'Hải Phòng', coordinates: null } }));
  assert.throws(() => toSuggestionInput({ ...draft, targetSoc: 20 }));
});

test('restores old drafts with a default and sends the current selection before saving', async () => {
  const { searchRadiusKm, ...oldDraft } = draft;
  assert.equal(searchRadiusKm, 15);
  stored.set('chargeops:trip-draft:v1:legacy', JSON.stringify(oldDraft));
  const restored = await readTripDraft('legacy');
  assert.deepEqual(restored, { ...oldDraft, searchRadiusKm: 10 });
  for (const radius of [5, 10, 15, 20]) {
    assert.equal(toSuggestionInput({ ...restored, searchRadiusKm: radius }).search_radius_km, radius);
  }
  assert.equal((await readTripDraft('legacy')).searchRadiusKm, 10);
  assert.throws(() => toSuggestionInput({ ...restored, searchRadiusKm: 12 }));
});

test('suggest and preview do not call the save endpoint', async () => {
  const response = await tripWorkflowService.suggest(toSuggestionInput(draft));
  assert.equal(response.result.mode, 'NEARBY');
  assert.deepEqual(response.result.stations, []);
  await tripWorkflowService.preview({ suggestion_id: 'suggestion', source: 'suggested', stops: [] });
  assert.deepEqual(calls.map(([url]) => url), ['/v1/suggestions/stations', '/v1/trips/preview']);
  await tripWorkflowService.save('preview');
  assert.deepEqual(calls.at(-1), ['/v1/trips', { plan_id: 'preview' }]);
});

test('a single selected stop requests progress and preserves the remaining red route', async (context) => {
  const { axiosClient } = mocks['@/src/lib/api/axiosClient'];
  const input = { suggestion_id: 'suggestion', source: 'manual', stops: [{ station_id: 'a' }] };
  const progress = {
    reachable: [{ latitude: 10, longitude: 106 }, { latitude: 10, longitude: 107 }],
    beyond_reserve: [{ latitude: 10, longitude: 107 }, { latitude: 10, longitude: 108 }],
    remaining_range_km: 100, blocked_station: null, preview: null, stops: [],
  };
  const post = context.mock.method(axiosClient, 'post', async () => ({ data: { data: progress } }));
  assert.deepEqual(await tripWorkflowService.progress(input), progress);
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments.slice(0, 2), ['/v1/trips/progress', input]);
});

test('a malformed HTTP success is a response validation error', async (context) => {
  const { axiosClient } = mocks['@/src/lib/api/axiosClient'];
  context.mock.method(axiosClient, 'post', async () => ({ status: 200, data: { success: true, data: {} } }));
  await assert.rejects(() => tripWorkflowService.suggest(toSuggestionInput(draft)), SuggestionResponseError);
});

test('development logger filters values before sending them to the Console', (context) => {
  const loggerPath = path.resolve(__dirname, '../src/lib/logging/devLogger.ts');
  const printer = context.mock.method(console, 'debug', () => undefined);
  loadSource(loggerPath).createDevLogger('Test').debug('disabled');
  assert.equal(printer.mock.callCount(), 0);
  globalThis.__DEV__ = true;
  context.after(() => { delete globalThis.__DEV__; });
  loaded.delete(loggerPath);
  const { createDevLogger } = loadSource(loggerPath);
  createDevLogger('Test').debug('test', {
    method: 'POST', endpoint: 'https://secret.test/v1/trips/abc123?token=very-secret',
    body: {
      origin: { latitude: 21.028511, longitude: 105.804817, address: 'Private address' },
      email: 'test@example.test', password: 'VerySecretPassword', otp: '123456',
      access_token: 'access-secret', api_key: 'key-secret', initial_soc: 0.2, stations: [{ name: 'Private name' }],
    },
  });
  const details = printer.mock.calls[0].arguments[1];
  assert.deepEqual(details, { method: 'POST', endpoint: '/v1/trips/:param', body: {
    origin: '[redacted]', email: '[redacted]', password: '[redacted]', otp: '[redacted]',
    access_token: '[redacted]', api_key: '[redacted]', initial_soc: 0.2, stations: { count: 1 },
  } });
});

test('only multi-stop mode can plan manually and save a verified manual preview', () => {
  const { SUGGESTION_MODES } = loadSource(trips('schemas/tripSuggestionResponse.ts'));
  const { tripPlanActions } = loadSource(trips('utils/tripPlanActions.ts'));
  assert.equal(SUGGESTION_MODES.length, 6);
  for (const mode of SUGGESTION_MODES) {
    const manual = mode === 'MULTI_STOP_REQUIRED';
    assert.deepEqual(tripPlanActions(mode), { manual, save: false });
    assert.deepEqual(tripPlanActions(mode, 'suggested'), { manual, save: false });
    assert.deepEqual(tripPlanActions(mode, 'manual'), { manual, save: manual });
  }
  assert.deepEqual(tripPlanActions(undefined, 'manual'), { manual: false, save: false });
});
