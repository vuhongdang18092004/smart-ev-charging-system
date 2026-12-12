const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const jsx = (type, props) => ({ type, props });
const constant = (value) => () => value;

function loadScreen(relativePath, mocks) {
  const filename = path.resolve(__dirname, '../src/features', relativePath);
  const screen = new Module(filename, module);
  screen.require = (id) => {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    assert.ok(Object.hasOwn(mocks, id), `Unexpected import: ${id}`);
    return mocks[id];
  };
  screen._compile(ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  return screen.exports;
}

function elements(tree) {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree?.props) return [];
  return [tree, ...elements(tree.props.children)];
}

const ui = {
  '@/components/themed-text': { ThemedText: 'Text' },
  '@/src/components/base/BaseButton': { BaseButton: 'Button' },
  '@/src/components/layout/DriverScreen': { DriverScreen: 'Screen', DriverCard: 'Card' },
};

test('TC15 displays the QR payload for a pending VIP payment order', () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  const order = { status: 'PENDING', qr_code: 'fixture-qr', amount_vnd: 10000, order_code: 42 };
  const { PaymentScreen } = loadScreen('membership/screens/PaymentScreen.tsx', {
    ...ui,
    '@tanstack/react-query': { useQuery: constant({ data: order }), useQueryClient: constant({}) },
    'expo-router': { useFocusEffect: () => {}, useLocalSearchParams: constant({ id }) },
    react: { useState: (value) => [value, () => {}], useCallback: (fn) => fn, useEffect: () => {}, useRef: (current) => ({ current }) },
    'react-native': { AppState: { currentState: 'active' } },
    zod: require('zod'),
    '@/src/components/base/DriverResults': { DriverResults: 'Results' },
    '../components/VietQr': { VietQr: 'VietQr' },
    '../components/TransferDetails': { TransferDetails: 'TransferDetails' },
    '@/src/lib/formatVnd': { formatVnd: String },
    '../constants': { QUERY: { payment: (key) => [key] }, statuses: {}, formatDate: String },
    '../hooks': {},
    '../payment-state': { checkoutLink: constant(undefined), fulfilled: constant(false), pollable: constant(true) },
    '../service': {},
  });

  const screen = PaymentScreen();
  const renderOrder = () => elements(screen.type(screen.props));
  assert.deepEqual(renderOrder().filter((element) => element.type === 'VietQr').map((element) => element.props.payload), ['fixture-qr']);
  order.status = 'EXPIRED';
  assert.equal(renderOrder().some((element) => element.type === 'VietQr'), false);
});

test('TC25 sends the entered question and renders the returned chatbot answer', async () => {
  const states = [];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let answerReady;
  const updated = new Promise((resolve) => { answerReady = resolve; });
  const question = 'Tìm trạm Fixture';
  const answer = 'Tìm thấy một trạm phù hợp.';
  const calls = [];
  const { StationChatScreen } = loadScreen('station-chat/screens/StationChatScreen.tsx', {
    ...ui,
    '@expo/vector-icons/Ionicons': 'Icon',
    'expo-router': { useRouter: constant({}) },
    '@tanstack/react-query': { useMutation: ({ mutationFn }) => ({ mutateAsync: mutationFn }) },
    react: {
      useState(initial) {
        const index = stateIndex++;
        states[index] ??= initial;
        return [states[index], (value) => {
          states[index] = typeof value === 'function' ? value(states[index]) : value;
        }];
      },
      useRef: (current) => refs[refIndex++] ??= { current },
    },
    'react-native': { Keyboard: { dismiss: answerReady }, StyleSheet: { create: (styles) => styles }, View: 'View' },
    '@/constants/theme': { Colors: { light: {} } },
    '@/hooks/use-color-scheme': { useColorScheme: constant('light') },
    '@/src/components/base/BaseInput': { BaseInput: 'Input' },
    '@/src/components/base/ChoiceChip': { ChoiceChip: 'Chip' },
    '@/src/constants/driverCopy': { DRIVER_COPY: { stationStatuses: {} } },
    '@/src/constants/theme': { radius: {}, spacing: {}, typography: {} },
    '@/src/lib/api/apiError': { ApiError: Error },
    '@/src/features/stations/utils/stationPrice': { formatStationPrice: String },
    '../constants/stationChatCopy': { STATION_CHAT_COPY: { examples: [], send: 'Gửi' } },
    '../services/stationChatService': {
      async askStationChat(input) {
        calls.push(input);
        return { message: answer, stations: [{ id: 'station-1', name: 'Trạm Fixture', connector_codes: ['CCS2'] }] };
      },
    },
  });

  function render() {
    stateIndex = 0;
    refIndex = 0;
    return elements(StationChatScreen());
  }

  render().find((element) => element.type === 'Input').props.onChangeText(question);
  render().find((element) => element.type === 'Button' && element.props.label === 'Gửi').props.onPress();
  assert.deepEqual(calls, [{ question, context: undefined }]);
  await updated;
  const displayed = render().filter((element) => element.type === 'Text').map((element) => element.props.children);
  assert.ok(displayed.includes(answer));
  assert.ok(displayed.includes('Trạm Fixture'));
});
