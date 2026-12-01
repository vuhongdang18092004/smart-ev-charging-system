const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const feature = 'src/features/ai-chat/';
const id = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const assistant = { id, conversation_id: other, status: 'PENDING', role: 'ASSISTANT', content: '',
  actions: [], created_at: '2026-12-01T00:00:00Z' };
const calls = [];
let token, refreshes, respond, restRespond;
const axios = Object.fromEntries(['get', 'post', 'patch', 'delete'].map((method) => [method, async (...args) => {
  calls.push([method, ...args]);
  return { data: { success: true, data: restRespond } };
}]));
const mocks = {
  'expo/fetch': { fetch: (...args) => respond(...args) },
  '@/src/constants/config': { MOBILE_API_URL: 'https://backend.example.test/api' },
  '@/src/lib/api/axiosClient': { axiosClient: axios, getSessionTransport: () => ({
    accessToken: () => token,
    refresh: async () => { refreshes++; token = 'new-fixture'; },
  }) },
};
const loaded = new Map();
function load(name) {
  const filename = path.resolve(root, name);
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const mod = new Module(filename, require.main);
  loaded.set(filename, mod);
  mod.paths = module.paths;
  mod.require = (imported) => mocks[imported] ?? (imported.startsWith('@/') ? load(imported.slice(2) + '.ts')
    : imported.startsWith('.') ? load(path.resolve(path.dirname(filename), imported + '.ts')) : require(imported));
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } });
  mod._compile(source.outputText, filename);
  return mod.exports;
}

const { messageInput, messageSchema } = load(feature + 'schemas/chat.ts');
const { createSseParser, createMessageStream } = load(feature + 'utils/streamProtocol.ts');
const { prepareSubmission } = load(feature + 'utils/submission.ts');
const { actionSchema, actionRoute } = load(feature + 'utils/actions.ts');
const { speechText } = load(feature + 'utils/messageText.ts');
const { aiChat } = load(feature + 'services/aiChatService.ts');
const { streamMessage } = load(feature + 'services/aiStreamService.ts');

function event(name, sequence, content, status = 'PROCESSING', messageId = id) {
  return 'event:' + name + '\r\ndata:' + JSON.stringify({ message_id: messageId, sequence, content, status }) + '\r\n\r\n';
}

test('ignores duplicate, foreign and post-terminal events, and emits incremental text before terminal', () => {
  const seen = [];
  const parse = createSseParser(createMessageStream(assistant, (message) => seen.push(message)));
  const start = event('started', 1, 'Chào ');
  parse(start.slice(0, 23));
  parse(start.slice(23) + ': heartbeat\r\n\r\n' + event('delta', 2, 'bạn'));
  assert.equal(seen.at(-1).content, 'Chào bạn');
  parse(event('delta', 2, 'duplicate') + event('delta', 3, 'foreign', 'PROCESSING', other));
  parse(event('cancelled', 3, 'Chào bạn', 'CANCELLED') + event('delta', 4, 'late'));
  assert.equal(seen.length, 3);
  assert.equal(seen.at(-1).status, 'CANCELLED');
  assert.equal(seen.at(-1).content, 'Chào bạn');
});

test('reconnect replaces partial text and late subscribers get final snapshot', () => {
  const seen = [];
  const parse = createSseParser(createMessageStream({ ...assistant, content: 'Chào ' }, (message) => seen.push(message)));
  parse(event('started', 1, 'Chào bạn') + event('delta', 2, '!'));
  assert.equal(seen.at(-1).content, 'Chào bạn!');
  let late;
  createSseParser(createMessageStream(assistant, (message) => { late = message; }))(
    event('started', 1, 'Canonical', 'COMPLETED'));
  assert.equal(late.content, 'Canonical');
  assert.equal(late.status, 'COMPLETED');
});

test('send validates content and retry preserves the original VOICE request ID', () => {
  assert.equal(messageInput.safeParse('   ').success, false);
  assert.equal(messageInput.safeParse('x'.repeat(3001)).success, false);
  const first = prepareSubmission(undefined, 'Bản ghi', 'VOICE', undefined, () => id);
  first.conversation = other;
  assert.equal(prepareSubmission(first, 'Bản ghi', undefined, undefined, () => other), first);
  const changed = prepareSubmission(first, 'Khác', undefined, undefined, () => other);
  assert.equal(changed.requestId, other);
  assert.equal(changed.conversation, other);
  assert.equal(changed.type, 'TEXT');
});

test('Axios service uses actual Phase 1 wire fields and separate regenerate endpoint', async () => {
  const user = { ...assistant, id: other, role: 'USER', status: 'COMPLETED', input_type: 'VOICE' };
  restRespond = { user_message: user, assistant_message: assistant };
  const accepted = await aiChat.send(other, 'Bản ghi', 'VOICE', id);
  assert.equal(accepted.user_message.input_type, 'VOICE');
  assert.deepEqual(calls.at(-1), ['post', '/v1/ai/conversations/' + other + '/messages',
    { content: 'Bản ghi', input_type: 'VOICE', client_request_id: id }, undefined]);
  restRespond = assistant;
  await aiChat.regenerate(id);
  assert.deepEqual(calls.at(-1), ['post', '/v1/ai/messages/' + id + '/regenerate']);
  await aiChat.cancel(id);
  assert.deepEqual(calls.at(-1), ['post', '/v1/ai/messages/' + id + '/cancel']);
  assert.equal(messageSchema.safeParse({ ...assistant, status: 'UNKNOWN' }).success, false);
});

test('stream transport refreshes once and decodes split Vietnamese UTF-8', async () => {
  const headers = [];
  token = 'old-fixture';
  refreshes = 0;
  respond = async (url, options) => {
    assert.equal(url, 'https://backend.example.test/api/v1/ai/messages/' + id + '/stream');
    headers.push(options.headers.Authorization);
    if (headers.length === 1) return new Response(null, { status: 401 });
    const bytes = new TextEncoder().encode(event('started', 1, 'Tiếng Việt'));
    return new Response(new ReadableStream({
      start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); },
    }), { headers: { 'content-type': 'text/event-stream' } });
  };
  let result;
  await streamMessage(id, new AbortController().signal, createMessageStream(assistant, (message) => { result = message; }));
  assert.equal(result.content, 'Tiếng Việt');
  assert.equal(refreshes, 1);
  assert.deepEqual(headers, ['Bearer old-fixture', 'Bearer new-fixture']);
  respond = () => new Response(null, { status: 401 });
  await assert.rejects(streamMessage(id, new AbortController().signal, () => {}), { status: 401 });
  assert.equal(refreshes, 2);
});

test('actions whitelist only compatible routes and speech strips Markdown links and IDs', () => {
  const details = actionSchema.parse({ type: 'OPEN_STATION_DETAIL', label: 'Chi tiết', payload: { station_id: id } });
  assert.deepEqual(actionRoute(details), { pathname: '/stations/[id]', params: { id } });
  assert.equal(actionSchema.safeParse({ type: 'OPEN_FAVORITES', label: 'Open', payload: { route: 'https://example.test' } }).success, false);
  assert.equal(actionSchema.safeParse({ type: 'UNKNOWN', label: 'Open', payload: {} }).success, false);
  const trips = actionSchema.parse({ type: 'OPEN_SAVED_TRIPS', label: 'Trips', payload: {} });
  assert.equal(actionRoute(trips), '/saved-trips');
  assert.equal(speechText('**Đọc** [đây](https://example.test) ' + id), 'Đọc đây');
  assert.equal(speechText('{"station_id":"hidden"}'), '');
});

test('search/map actions share canonical filters and reserve GPS payload for the permission flow', () => {
  const { stationSearchParams } = load('src/features/stations/schemas/stationSearch.ts');
  const filters = { area: 'Hà Đông', operator_ids: [id], brand_ids: [other], statuses: ['open'],
    connector_type_ids: [other], min_power_kw: 60, max_price_per_kwh: 5000, max_price_exclusive: true,
    available_connector_only: true, latitude: 21, longitude: 105.8, radius_km: 5 };
  const payload = { filters, location_name: 'Phenikaa', current_location: false };
  const search = actionSchema.parse({ type: 'OPEN_STATION_SEARCH', label: 'Danh sách', payload });
  const map = actionSchema.parse({ type: 'OPEN_MAP', label: 'Bản đồ', payload });
  assert.deepEqual(actionRoute(search, id), { pathname: '/stations', params: { preset: id } });
  assert.deepEqual(actionRoute(map, id), { pathname: '/station-map', params: { preset: id } });
  assert.deepEqual(stationSearchParams(search.payload.filters), { area: 'Hà Đông', operatorIds: id,
    brandIds: other, statuses: 'open', connectorTypeIds: other, minPowerKw: 60, maxPricePerKwh: 5000,
    maxPriceExclusive: true, availableConnectorOnly: true, latitude: 21, longitude: 105.8, radiusKm: 5 });
  assert.equal(actionSchema.safeParse({ type: 'OPEN_MAP', label: 'GPS',
    payload: { ...payload, current_location: true } }).success, false);
  assert.equal(actionSchema.safeParse({ type: 'OPEN_MAP', label: 'GPS',
    payload: { filters: { radius_km: 5 }, current_location: true } }).success, true);
});

test('confirmation cards accept only a backend action reference and a canonical state', () => {
  const { confirmationAction, confirmationEnvelope } = load(feature + 'schemas/confirmation.ts');
  assert.equal(confirmationAction.safeParse({type:'CONFIRM_MUTATION',payload:{confirmation_id:id}}).success,true);
  assert.equal(confirmationAction.safeParse({type:'CONFIRM_MUTATION',payload:{confirmation_id:id,confirmed:true}}).success,false);
  assert.equal(confirmationAction.safeParse({type:'CONFIRM_MUTATION',payload:{station_id:id}}).success,false);
  assert.equal(confirmationEnvelope.safeParse({success:true,data:{id,operation:'DELETE_TRIP',summary:'Fixture',
    status:'EXPIRED',expires_at:'2026-12-01T00:00:00Z'}}).success,true);
  assert.equal(confirmationEnvelope.safeParse({success:true,data:{id,operation:'BULK_DELETE',summary:'Fixture',
    status:'COMPLETED',expires_at:'2026-12-01T00:00:00Z'}}).success,false);
});

test('streams Vietnamese EV comparisons and keeps VND and energy units for reading aloud', () => {
  const seen = [];
  const parse = createSseParser(createMessageStream(assistant, (message) => seen.push(message)));
  const heading = '**So sánh xe:** Mẫu A: 60 kWh, mẫu B: 48 kWh.';
  const amount = '\nChi phí ước tính: 144.000 đồng cho 36 kWh.';
  parse(event('started', 1, '') + event('delta', 2, heading) + event('delta', 3, amount));
  parse(event('completed', 4, heading + amount, 'COMPLETED'));
  assert.equal(seen.at(-1).content, heading + amount);
  assert.equal(speechText(seen.at(-1).content),
    'So sánh xe: Mẫu A: 60 kWh, mẫu B: 48 kWh.' + amount);
});
