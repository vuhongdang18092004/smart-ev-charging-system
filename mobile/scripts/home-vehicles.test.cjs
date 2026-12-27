const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');

const noop = () => {};
let mode = 'light';
let dimensions = { width: 360, fontScale: 1 };
const native = {
  Platform: { select: v => v.default }, StyleSheet: { create: v => v }, View: 'View',
  useWindowDimensions: () => dimensions, Switch: 'Switch', Pressable: 'Pressable',
};
const hooks = {
  useState: value => [value, noop], useRef: current => ({ current }), useEffect: fn => fn(),
  useMemo: fn => fn(), useCallback: fn => fn, useColorScheme: () => mode,
  useAuth: () => ({ state: { status: 'authenticated', user: { id: 'driver' } } }),
  useVehicleStore: fn => fn({}), useTripDraft: () => ({ state: { status: 'ready', draft: {} } }),
  useTripDraftAutosave: () => ({}), AUTH_COPY: { greeting: () => 'Hello' },
  createDevLogger: () => ({ debug: noop }), useMembership: () => ({}),
};
const mocks = {
  'react/jsx-runtime': require('react/jsx-runtime'), 'react-native': native, zod: require('zod'),
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icon' },
  '@react-native-community/slider': { __esModule: true, default: 'Slider' },
};
function load(file, overrides = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const mod = new Module(filename, module);
  mod.require = id => overrides[id] ?? mocks[id] ?? new Proxy(hooks, { get: (obj, key) => obj[key] ?? key });
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText, filename);
  return mod.exports;
}
const feature = (file, overrides) => load('src/features/' + file, overrides);
const { Tones } = mocks['@/constants/theme'] = load('constants/theme.ts');
mocks['@/src/constants/theme'] = load('src/constants/theme.ts');
mocks['@/src/features/vehicles/constants'] = mocks['../constants'] = feature('vehicles/constants.ts');
const { vehicleDisplay, vehicleNumber } = mocks['../utils/vehicleDisplay'] = feature('vehicles/utils/vehicleDisplay.ts');
const { VehicleCard } = feature('vehicles/components/VehicleCard.tsx');
const { VehicleMetrics, VehicleSpecifications } = feature('vehicles/components/VehicleSpecifications.tsx');
const { MetricTile } = load('src/components/base/MetricTile.tsx');
const tree = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(tree)] : [];
const all = (root, type) => tree(root).filter(n => n.type === type).map(n => n.props);
const find = (root, type) => all(root, type)[0];
const render = node => node.type(node.props);
const model = { id: 'm', brand_id: 'b', brand_name: 'BYD', model: 'BYD ATTO 3', battery_kwh: 60.5, consumption_kwh_per_km: 0.153 };
const vehicle = { name: 'Xe nhà', id: 'v', vehicle_info_id: 'm', vehicle_option: model };

test('only skip a separate whole brand prefix, preserving model, nickname and version', () => {
  for (const [brand_name, name, expected] of [
    ['BYD', 'BYD ATTO 3', 'BYD ATTO 3'], ['VinFast', 'vinfast VF 5 Plus', 'vinfast VF 5 Plus'],
    ['BYD', 'ATTO 3', 'BYD ATTO 3'], ['EV', 'EVolution', 'EV EVolution'], ['EV', 'My EV', 'EV My EV'],
    [undefined, 'City', 'City'], ['BYD', undefined, 'BYD'],
  ]) assert.equal(vehicleDisplay({ brand_name, model: name }).title, expected);
  assert.deepEqual(vehicleDisplay(model, vehicle.name), { title: vehicle.name, subtitle: model.model });
  assert.equal(vehicleDisplay(undefined).title, 'Xe của tôi');
});

test('hero uses selected vehicle, switch callback and safe fallback', () => {
  let changes = 0;
  const hero = v => VehicleCard({ vehicle: v, mode: 'hero', onSwitch: () => changes++ });
  const card = hero(vehicle);
  assert.equal(card.props.variant, 'hero');
  assert.equal(find(card, 'VehicleMetrics').model, model);
  assert.equal(find(card, 'StatusBadge').label, 'Đang sử dụng');
  find(card, 'IconButton').onPress();
  assert.equal(changes, 1);
  assert.equal(find(hero({}), 'VehicleMetrics'), undefined);
});

test('empty home and unselected list use the existing route without selecting a vehicle', () => {
  for (const data of [[], [vehicle]]) {
    const paths = [];
    const { DriverHomeScreen } = feature('profile/screens/DriverHomeScreen.tsx', {
      'expo-router': { useRouter: () => ({ push: p => paths.push(p) }) },
      '@/src/features/vehicles/hooks/useVehicles': { useDriverVehicles: () => ({ data, isSuccess: true }) },
    });
    const screen = render(DriverHomeScreen());
    assert.ok(screen.props.tabScreen && screen.props.fixedHeader);
    const action = find(screen, 'DriverEmpty').action.props;
    assert.equal(action.label, data.length ? 'Chọn xe' : 'Thêm xe');
    assert.equal(find(screen, 'TripRecommendations').draft.vehicleId, null);
    action.onPress();
    assert.deepEqual(paths, ['/vehicles']);
  }
});

test('metric grid wraps on narrow screens or large text and keeps values and units separate', () => {
  for (const width of [320,360,412]) for (const fontScale of [1,1.3,1.5]) {
    dimensions = { width, fontScale };
    const grid = VehicleMetrics({ model });
    assert.equal(!!grid.props.children[0].props.style[1], width === 320 || fontScale > 1);
    const tiles = all(grid, 'MetricTile');
    assert.deepEqual(tiles.map(t => t.unit), ['kWh','kWh/km','kW','kW']);
    assert.deepEqual(tiles.map(t => t.value), ['60,5','0,153',undefined,undefined]);
    assert.ok(all(MetricTile(tiles[2]), 'ThemedText').some(t => t.children === '—'));
  }
  assert.equal(vehicleNumber(NaN), undefined);
  assert.equal(vehicleNumber(null), undefined);
  assert.equal(vehicleNumber(0), '0');
  assert.equal(vehicleNumber(12345.678), '12.345,678');
  const connector = { id: 'c', current_type: 'DC', name: 'CCS2', is_active: true };
  assert.deepEqual(all(VehicleSpecifications({ model: { connector_types: [connector] } }), 'StatusBadge').map(t => t.label), ['CCS2 · DC']);
});

function garage(initialTab = "mine") {
  const calls = [], state = [];
  let cursor, confirmation;
  const { VehiclesScreen } = feature('vehicles/screens/VehiclesScreen.tsx', {
    react: { useEffect: noop, useState: initial => {
      const i = cursor++;
      return [state[i] ?? (initial === "catalog" ? initialTab : initial), value => { state[i] = value; }];
    } },
    '@tanstack/react-query': { useQuery: () => ({ data: [model], isPending: false, isError: false }) },
    'react-native': { ...native, Alert: { alert: (_, __, buttons) => { confirmation = buttons; } } },
    '@/src/store/vehicleStore': { useVehicleStore: fn => fn({ select: (...args) => calls.push(args) }) },
    '../hooks/useVehicles': { useVehicles: id => ({
      data: { options: [model], vehicles: [vehicle] }, detail: id && { vehicle },
      submit: fn => fn(), save: (...args) => calls.push(args), remove: id => calls.push(id),
    }) },
  });
  const screen = () => { cursor = 0; return VehiclesScreen(); };
  return { screen, card: () => VehicleCard(find(screen(), 'VehicleCard')), calls, confirm: () => confirmation };
}

test('selector, detail, edit and active state dispatch independent actions', () => {
  const g = garage();
  find(g.card(), 'BaseButton').onPress();
  assert.deepEqual(g.calls, [['driver','v']]);
  all(g.card(), 'IconButton')[0].onPress();
  assert.equal(find(g.screen(), 'VehicleCard').mode, 'detail');
  find(g.card(), 'IconButton').onPress();
  assert.equal(find(g.screen(), 'BaseInput').value, vehicle.name);
  find(g.screen(), 'BaseButton').onPress();
  assert.deepEqual(g.calls[1], ['m',vehicle.name,'v']);
  const active = VehicleCard({ vehicle, option: model, mode: 'list', active: true, onSelect: noop });
  assert.equal(find(active,'BaseButton'), undefined);
  assert.ok(find(active,'StatusBadge'));
});

test('delete requires explicit confirmation', () => {
  const g = garage();
  all(g.card(),'IconButton')[2].onPress();
  assert.deepEqual(g.calls, []);
  assert.equal(g.confirm()[0].style,'cancel');
  g.confirm()[1].onPress();
  assert.deepEqual(g.calls,['v']);
});

test('add preserves nickname and option across theme change', () => {
  const g = garage();
  find(g.screen(),'BaseButton').onPress();
  assert.ok(find(g.screen(),'BaseButton').disabled);
  all(g.screen(),'ChoiceChip')[2].onPress();
  all(g.screen(),'ChoiceChip')[3].onPress();
  find(g.screen(),'BaseInput').onChangeText('Xe riêng');
  mode = 'dark';
  find(g.screen(),'BaseButton').onPress();
  assert.deepEqual(g.calls,[['m','Xe riêng',undefined]]);
});

mocks['../constants/tripCopy'] = feature('trips/constants/tripCopy.ts');
const { initialTripDraft } = mocks['../schemas/tripDraftSchema'] = feature('trips/schemas/tripDraftSchema.ts');
const { toSuggestionInput } = mocks['../utils/tripSuggestionInput'] = feature('trips/utils/tripSuggestionInput.ts');
const draft = { ...initialTripDraft, vehicleId: '10000000-0000-4000-8000-000000000001',
  origin: { input: 'Hà Nội', coordinates: { latitude: 21, longitude: 105 } } };

test('SOC controls preserve limits, tone pairs, precise percentages and radius payload', () => {
  const { TripSetupForm } = feature('trips/components/TripSetupForm.tsx');
  for (mode of ['light','dark']) {
    const changed = {};
    const form = TripSetupForm({ draft, onChange: patch => Object.assign(changed,patch) });
    const sliders = tree(form).filter(n => n.type.name === 'BatterySlider').map(render);
    assert.equal(sliders[0].props.style[1].backgroundColor, Tones[mode].energy.background);
    sliders.forEach((node,i) => {
      const control = find(node,'Slider');
      assert.deepEqual([control.minimumValue, control.maximumValue, control.step], [0,i === 2 ? 50 : 100,1]);
      control.onValueChange([42,87,12][i]);
    });
    all(form,'ChoiceChip')[2].onPress();
    const payload = toSuggestionInput({ ...draft,...changed });
    assert.deepEqual([payload.initial_soc,payload.target_soc,payload.reserve_soc,payload.search_radius_km],[0.42,0.87,0.12,15]);
  }
});

test('GPS and address buttons dispatch only on press, ignore double taps and preserve coordinates', async () => {
  const calls = [], updates = [];
  const { TripPointField } = feature('trips/components/TripPointField.tsx', {
    '@/src/features/maps/hooks/useCurrentPosition': { useCurrentPosition: () => ({ locate: async () => {
      calls.push('gps'); return [105.12345678,21];
    } }) },
    '../services/tripGeocoding': { resolveTripPoint: async text => { calls.push(text); return draft.origin; } },
  });
  const point = { input: 'Hà Nội', coordinates: null };
  const buttons = allowGps => all(TripPointField({ point, allowGps, onChange: v => updates.push(v) }), 'BaseButton');
  const [gps,address] = buttons(true);
  assert.equal(buttons(false).length,1);
  assert.deepEqual(calls,[]);
  gps.onPress(); gps.onPress();
  await Promise.resolve();
  address.onPress();
  await Promise.resolve();
  assert.deepEqual(calls,['gps','Hà Nội']);
  assert.deepEqual(updates[0].coordinates,{ longitude: 105.12345678, latitude: 21 });
  assert.equal(updates[1], draft.origin);
});

test('trip validation rejects missing inputs and inconsistent target', () => {
  for (const patch of [{ vehicleId: null }, { origin: initialTripDraft.origin },
    { destination: initialTripDraft.origin }, { targetSoc: 10 }, { reserveSoc: 51 }]) {
    assert.throws(() => toSuggestionInput({ ...draft,...patch }));
  }
});

test('suggestion CTA calls the mutation once during an in-flight request', async () => {
  const requests = [];
  const cache = { removeQueries: noop, invalidateQueries: noop, setQueryData: noop };
  const { TripRecommendations } = feature('trips/components/TripRecommendations.tsx', {
    '../hooks/useTripOperation': feature('trips/hooks/useTripOperation.ts'),
    'expo-router': { useRouter: () => ({ push: noop }), useFocusEffect: fn => fn() },
    '../utils/suggestionSession': { sessionLifetime: 1000, suggestionResultKey: id => [id] },
    '@tanstack/react-query': { useQueryClient: () => cache, useMutation: () => ({
      mutateAsync: async input => { requests.push(input); return { suggestion_id: 'test' }; },
    }) },
  });
  const button = find(render(TripRecommendations({ draft })), 'BaseButton');
  assert.deepEqual(requests,[]);
  button.onPress(); button.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests,[toSuggestionInput(draft)]);
});

test('home quota hides unknown counts and does not format a missing reset date',()=>{
  let data={total_remaining:null};
  const {TripRecommendations}=feature('trips/components/TripRecommendations.tsx',{
    '@/src/features/membership/hooks':{useMembership:()=>({data})},
    '@/src/features/membership/constants':feature('membership/constants.ts'),
    '../hooks/useTripOperation':feature('trips/hooks/useTripOperation.ts'),
    'expo-router':{useRouter:()=>({}),useFocusEffect:fn=>fn()},
    '@tanstack/react-query':{useQueryClient:()=>({removeQueries:noop}),useMutation:()=>({})},
  });
  const draw=()=>render(TripRecommendations({draft}));
  assert.equal(find(draw(),'StatusBadge'),undefined);
  data={total_remaining:0};
  assert.match(find(draw(),'StatusBadge').label,/Còn 0/);
  data={total_remaining:4};
  assert.match(find(draw(),'StatusBadge').label,/Còn 4/);
});

test('catalog distinguishes models already in the driver garage', () => {
  const g = garage('catalog');
  assert.ok(all(g.screen(), 'BaseButton').some(button => button.label === 'Đã thêm vào xe của tôi' && button.disabled));
});
