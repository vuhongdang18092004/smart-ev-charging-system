const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');

// Render the real JSX with native controls and data hooks replaced by local stubs.
const retry = () => {};
const hooks = {
  useFavorites: () => ({ ids: [] }),
  useRouter: () => ({}), useLocalSearchParams: () => ({ q: 'EV' }),
  useColorScheme: () => 'dark', useAuthForm: () => ({}),
  useAuth: () => ({ state: { status: 'authenticated', user: { id: '1', name: 'An' } } }),
  useDriverVehicles: () => ({}), useVehicleStore: () => undefined,
  useTripDraft: () => ({ state: { status: 'ready', draft: {} } }), useTripDraftAutosave: () => ({}),
  useSearchPreset: () => undefined, useStationFilterStore: () => ({}),
  useApiResource: () => ({ resource: { status: 'loading' }, refreshing: true, retry }),
  useMutation: () => ({}), useRef: current => ({ current }),
  useMemo: fn => fn(), useCallback: fn => fn, useState: initial => [initial], useEffect: () => {},
};
const stubs = {
  'react/jsx-runtime': require('react/jsx-runtime'),
  'react-native': { Platform: { OS:'android' }, KeyboardAvoidingView:'KeyboardAvoidingView', useWindowDimensions: () => ({ width:360,fontScale:1 }), StyleSheet: { create: styles => styles }, View: 'View', ScrollView: 'ScrollView', RefreshControl: 'RefreshControl' },
  '@/constants/theme': { Colors: { dark: { background: '#111', icon: '#aaa' } } },
};
function load(file, overrides = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const source = new Module(filename, module);
  source.require = id => overrides[id] ?? stubs[id] ?? new Proxy(hooks, { get: (values, key) => values[key] ?? key });
  source._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  return source.exports;
}
for (const name of ['theme', 'authCopy', 'driverCopy']) {
  stubs['@/src/constants/' + name] = load('constants/' + name + '.ts');
}
stubs['../constants/stationChatCopy'] = load('features/station-chat/constants/stationChatCopy.ts');
const layout = load('components/layout/DriverScreen.tsx');
stubs['@/src/components/layout/DriverScreen'] = layout;
const children = node => React.Children.toArray(node.props.children);
const tree = node => React.isValidElement(node) ? [node, ...children(node).flatMap(tree)] : [];
const find = (node, type) => tree(node).find(item => item.type === type);

const validId = '10000000-0000-4000-8000-000000000001';
const stackStubs = {
  zod: require('zod'),
  'react-native': { ...stubs['react-native'], AppState: { currentState: 'active' } },
  '../constants': load('features/membership/constants.ts'),
  '../payment-state': load('features/membership/payment-state.ts'),
  '../utils/stationId': load('features/stations/utils/stationId.ts'),
  '../utils/stationLocation': { hasStationCoordinates: () => false },
  '@/src/features/stations/utils/stationLocation': { hasStationCoordinates: () => false },
  '@/src/lib/formatVnd': load('lib/formatVnd.ts'),
  '../hooks': { useMembership: () => ({}), useVipPlan: () => ({}) },
  '../hooks/useCurrentPosition': { useCurrentPosition: () => ({}) },
};
function stackScreen(feature, name, { params = { id: validId, slug: 'ev' }, query = {}, resource, title } = {}) {
  const Screen = load(`features/${feature}/screens/${name}.tsx`, {
    ...stackStubs,
    'expo-router': { ...hooks, useLocalSearchParams: () => params, useFocusEffect: () => {} },
    '@tanstack/react-query': { ...hooks, useQuery: () => query, useQueryClient: () => ({}) },
    '@/src/hooks/useApiResource': { useApiResource: () => ({ resource: resource ?? { status: 'loading' }, retry }) },
  })[name];
  let element = Screen();
  while (element.type !== layout.DriverScreen && typeof element.type === 'function') element = element.type(element.props);
  assert.equal(element.type, layout.DriverScreen);
  assert.equal(element.props.title, title);
  const root = layout.DriverScreen(element.props);
  assert.deepEqual(root.props.edges, ['left','right','bottom']);
  assert.deepEqual(children(root).map(n => n.type), ['ScrollView']);
  assert.deepEqual(tree(root).filter(n => n.props.accessibilityRole === 'header').map(n => n.props.children),
    title ? [title] : []);
  return root;
}

test('stack without a page title follows the resolved light or dark theme', () => {
  const Colors = { light: {background:'#fff'}, dark: {background:'#111'} };
  for (const scheme of ['light','dark']) {
    const { DriverScreen } = load('components/layout/DriverScreen.tsx', {
      '@/constants/theme': { Colors },
      '@/hooks/use-color-scheme': { useColorScheme: () => scheme },
    });
    const root = DriverScreen({ insetTop:false, children: React.createElement('Body') });
    assert.equal(Object.assign({}, ...root.props.style).backgroundColor, Colors[scheme].background);
    assert.ok(find(root,'Body'));
  }
});

test('stack body starts at the first child without an empty header or extra gap', () => {
  const screen = stackScreen('trips', 'SavedTripsScreen', { query: { data: [] } });
  const scroll = find(screen,'ScrollView');
  assert.deepEqual(children(children(scroll)[0]).map(n => n.type), ['DriverEmpty']);
  assert.equal(Object.assign({}, ...scroll.props.contentContainerStyle).padding, 16);
});

test('favorites keeps its description without a second heading', () => {
  const root = stackScreen('favorites', 'FavoritesScreen');
  assert.equal(find(root, 'ThemedText').props.children, 'Danh sách đồng bộ theo tài khoản.');
});

test('VIP and secondary map keep the loading body without duplicate headings', () => {
  for (const [feature, name] of [['membership','VipScreen'], ['maps','StationMapScreen']]) {
    assert.equal(find(stackScreen(feature,name), 'DriverResults').props.status, 'loading');
  }
});

test('payment retains invalid order, loading, error, QR, cancellation and success states', () => {
  const render = options => stackScreen('membership','PaymentScreen', options);
  assert.equal(find(render({ params: {} }), 'ThemedText').props.children, 'Đơn thanh toán không hợp lệ.');
  assert.equal(find(render(), 'DriverResults').props.status, 'loading');
  assert.equal(find(render({ query: { isError: true } }), 'DriverResults').props.status, 'error');
  const order = { amount_vnd: 50000, expires_at: '2026-01-01T00:00:00Z', qr_code: 'sample' };
  const pending = render({ query: { data: { ...order, status: 'PENDING' } } });
  assert.equal(find(pending, 'VietQr').props.payload, 'sample');
  const cancelled = render({ query: { data: { ...order, status: 'CANCELLED' } } });
  const { PaymentBadge } = load('features/membership/components/PaymentBadge.tsx', stackStubs);
  assert.equal(PaymentBadge(find(cancelled,'PaymentBadge').props).props.label,'Đã hủy');
  const success = render({ title: 'Thanh toán thành công!',
    query: { data: { ...order, status: 'PAID', fulfilled_at: order.expires_at } } });
  assert.ok(tree(success).some(n => n.props.label === 'Tiếp tục sử dụng'));
});

for (const [feature, name, data, title, description] of [
  ['stations','StationDetailsScreen',{ station: { name:'EV West', address:'West', images:[] }, connectors:[] },'EV West','West'],
  ['news','NewsArticleScreen',{ title:'EV Guide', summary:'Intro', content:'Article', published_at:'2026-01-01' },'EV Guide','Intro'],
]) {
  test(name + ' preserves retry and real content titles only', () => {
    const render = options => stackScreen(feature, name, options);
    assert.equal(find(render({ params: {} }), 'ThemedText').props.children, stubs['@/src/constants/driverCopy'].DRIVER_COPY.invalidLink);
    for (const status of ['loading','error']) {
      const result = find(render({ resource: { status } }), 'DriverResults');
      assert.equal(result.props.status,status);
      assert.equal(result.props.retry,retry);
    }
    if (data.station) {
      const root = render({ resource: { status:'ready', data } });
      const hero = find(root, 'StationSummary');
      assert.ok(hero.props.hero);
      assert.equal(hero.props.station.name, title);
      assert.equal(hero.props.station.address, description);
      return;
    }
    const ready = render({ resource: { status:'ready', data }, title });
    assert.ok(tree(ready).some(n => n.props.children === description));
  });
}

test('vehicle section and add/edit form headings remain visible', () => {
  for (const [form, heading] of [[undefined,'Phương tiện của bạn'], [{},'Thêm phương tiện mới'], [{id:validId},'Sửa thông tin xe']]) {
    let index = 0;
    const { VehiclesScreen } = load('features/vehicles/screens/VehiclesScreen.tsx', {
      react: { ...hooks, useState: initial => [++index === 2 ? form : initial] },
      '../hooks/useVehicles': { useVehicles: () => ({data:{vehicles:[],options:[]}}) },
    });
    assert.ok(tree(VehiclesScreen()).some(n => n.type === 'SectionHeader' && n.props.title === heading));
  }
});

for (const fixedHeader of [false, true]) {
  for (const tabScreen of [false, true]) {
    for (const insetTop of [false, true]) {
      test(`DriverScreen fixed=${fixedHeader} tab=${tabScreen} top=${insetTop}`, () => {
        const root = layout.DriverScreen({ fixedHeader, tabScreen, insetTop, title: 'Title',
          description: 'Description', children: [React.createElement('First'), React.createElement('Last')] });
        assert.deepEqual(root.props.edges, [...(insetTop ? ['top'] : []), 'left','right', ...(tabScreen ? [] : ['bottom'])]);
        const scroll = find(root, 'ScrollView');
        const title = tree(root).filter(n => n.props.accessibilityRole === 'header');
        assert.equal(title.length, 1);
        assert.equal(title[0].props.children, 'Title');
        assert.equal(tree(scroll).some(n => n.props.accessibilityRole === 'header'), !fixedHeader);
        assert.equal(children(root).length, fixedHeader ? 2 : 1);
        assert.equal(scroll.props.keyboardShouldPersistTaps, 'handled');
        const content = Object.assign({}, ...scroll.props.contentContainerStyle);
        assert.equal(content.padding, 16);
        assert.equal(content.paddingTop ?? content.padding, fixedHeader ? 4 : 16);
        assert.equal(content.paddingBottom ?? content.padding, tabScreen ? 16 : 32);
        assert.deepEqual(children(children(scroll)[0]).slice(-2).map(n => n.type), ['First','Last']);
        if (fixedHeader) {
          const header = children(root)[0];
          assert.equal(header.props.style.paddingBottom, 12);
          assert.equal(header.props.style.paddingBottom + content.paddingTop, 16);
          assert.equal(header.props.style.flexShrink, 0);
          assert.equal(header.props.style.height, undefined);
          assert.equal(header.props.style.paddingHorizontal, content.padding);
          assert.equal(children(header)[0].props.style.maxWidth, 560);
          assert.equal(children(header)[0].props.style, children(scroll)[0].props.style);
          assert.equal(scroll.props.style.flex, 1);
        }
      });
    }
  }
}

test('default header scrolls, empty fixed header leaves no spacer, right action stays interactive', () => {
  const normal = layout.DriverScreen({ title: 'Stack' });
  assert.ok(find(find(normal, 'ScrollView'), 'ThemedText'));
  assert.ok(normal.props.edges.includes('bottom'));
  const empty = layout.DriverScreen({ fixedHeader: true });
  assert.deepEqual(children(empty).map(n => n.type), ['ScrollView']);
  const content = Object.assign({}, ...find(empty, 'ScrollView').props.contentContainerStyle);
  assert.equal(content.paddingTop ?? content.padding, 16);
  let presses = 0;
  const root = layout.DriverScreen({ fixedHeader: true, headerRight: React.createElement('Toggle', { onPress: () => presses++ }) });
  find(children(root)[0], 'Toggle').props.onPress();
  assert.equal(presses, 1);
  assert.equal(root.props.style[1].backgroundColor, '#111');
});

for (const [feature, name, body] of [
  ['profile','DriverHomeScreen','TripSetupForm'], ['profile','ProfileScreen','ThemeSegmentedControl'],
  ['news','NewsScreen','BaseInput'], ['stations','StationSearchScreen','StationFilterSheet'],
  ['station-chat','StationChatScreen','BaseInput'],
]) {
  test(name + ' uses the intended layout and scrollable content', () => {
    let element = load(`features/${feature}/screens/${name}.tsx`)[name]();
    if (name === 'StationChatScreen') {
      assert.deepEqual(element.props.edges, ['top','left','right']);
      const keyboard = find(element, 'KeyboardAvoidingView');
      assert.equal(keyboard.props.behavior, 'height');
      const scroll = find(keyboard, 'ScrollView');
      assert.equal(scroll.props.keyboardShouldPersistTaps, 'handled');
      assert.equal(find(scroll, body), undefined);
      assert.ok(find(children(keyboard).at(-1),body).props.multiline);
      return;
    }
    if (element.type !== layout.DriverScreen) element = element.type(element.props);
    assert.equal(element.type, layout.DriverScreen);
    const fixed = true;
    assert.equal(!!element.props.fixedHeader, fixed);
    assert.equal(!!element.props.tabScreen, fixed);
    const root = layout.DriverScreen(element.props);
    const scroll = find(root, 'ScrollView');
    assert.ok(find(scroll, body));
    if (name === 'DriverHomeScreen') assert.ok(find(children(root)[0], 'QuickThemeToggle'));
    if (name === 'StationSearchScreen') {
      assert.equal(scroll.props.refreshControl.props.onRefresh, retry);
      assert.equal(scroll.props.refreshControl.props.refreshing, true);
      assert.equal(find(scroll, 'BaseInput').props.value, 'EV');
    }
  });
}
