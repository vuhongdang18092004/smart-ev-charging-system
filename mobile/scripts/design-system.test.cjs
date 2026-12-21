const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');

// Execute the component JSX and callbacks without Metro, native views or network.
let mode = 'light';
const native = {
  Platform: { select: values => values.default },
  StyleSheet: { create: styles => styles, hairlineWidth: 1 },
  ...Object.fromEntries(['View','Pressable','Text','TextInput','ActivityIndicator','ScrollView'].map(x => [x,x])),
};
const mocks = {
  'react/jsx-runtime': require('react/jsx-runtime'),
  'react-native': native,
  'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icon' },
  '@expo/vector-icons': { Ionicons: 'Icon' },
  '@/hooks/use-color-scheme': { useColorScheme: () => mode },
};
function load(file, overrides = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const mod = new Module(filename, module);
  mod.require = id => overrides[id] ?? mocks[id] ?? assert.fail('Unmocked import: ' + id);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText, filename);
  return mod.exports;
}
const theme = mocks['@/constants/theme'] = load('constants/theme.ts');
const { Colors, Tones } = theme;
const tokens = mocks['@/src/constants/theme'] = load('src/constants/theme.ts');
mocks['@/hooks/use-theme-color'] = load('hooks/use-theme-color.ts');
const { ThemedText } = mocks['@/components/themed-text'] = load('components/themed-text.tsx');
const base = name => load('src/components/base/' + name + '.tsx')[name];
const BaseButton = base('BaseButton');
const IconButton = base('IconButton');
const MetricTile = base('MetricTile');
const ChoiceChip = base('ChoiceChip');
const StatusBadge = base('StatusBadge');
const { DriverCard, DriverScreen } = load('src/components/layout/DriverScreen.tsx');
function style(node, pressed = false) {
  const s = node.props.style;
  return Object.assign({}, ...[typeof s === 'function' ? s({ pressed }) : s].flat(Infinity).filter(Boolean));
}
const tree = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(tree)] : [];
const find = (node, type) => tree(node).find(child => child.type === type);
const values = node => tree(node).map(child => child.props.children);
const noop = () => {};

function luminance(hex) {
  assert.match(hex, /^#[a-f0-9]{6}$/i);
  return hex.slice(1).match(/../g).reduce((sum, byte, i) => {
    const c = parseInt(byte, 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
}
function contrast(fg, bg, min = 4.5) {
  const a = luminance(fg), b = luminance(bg);
  const ratio = (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
  assert.ok(ratio >= min, fg + ' on ' + bg + ': ' + ratio);
  return ratio;
}

test('token parity, domain coverage and legacy success surface', () => {
  assert.deepEqual(Object.keys(Colors.light), Object.keys(Colors.dark));
  assert.deepEqual(Object.keys(Tones.light), Object.keys(Tones.dark));
  for (const name of ['brand','success','info','warning','danger','selected','vehicle','energy','battery',
    'batteryLow','batteryReserve','batteryTarget','chargingAC','chargingDC','gps','ai','vip']) assert.ok(Tones.light[name]);
  assert.equal(Colors.light.success, '#DCFCE7');
  assert.equal(Colors.dark.success, '#064E3B');
});

for (const scheme of ['light','dark']) {
  test(scheme + ' text, controls, focus and semantic pair contrast', () => {
    mode = scheme;
    const c = Colors[scheme];
    for (const bg of [c.background, c.surface]) {
      for (const ink of [c.textPrimary, c.textSecondary, c.textMuted, c.icon]) contrast(ink, bg);
      for (const line of [c.borderStrong,c.borderFocused,c.borderSelected,c.borderSecondary,c.focusRing]) contrast(line,bg,3);
    }
    contrast(c.onPrimary,c.primaryPressed);
    contrast(c.onTint,c.tint);
    contrast(c.danger,c.dangerSurface);
    const ratios = [];
    for (const [tone,pair] of Object.entries(Tones[scheme])) {
      ratios.push(contrast(pair.foreground,pair.background));
      contrast(c.textPrimary,pair.background);
      contrast(pair.border,c.surface,3);
      contrast(pair.border,pair.background,3);
      const badge = StatusBadge({ label: 'AC', tone });
      contrast(style(find(badge, ThemedText)).color,style(badge).backgroundColor);
      const tile = MetricTile({ label: 'Pin', value: 12, unit: 'kWh', tone });
      for (const line of tree(tile).filter(n => n.type === ThemedText)) contrast(style(line).color,style(tile).backgroundColor);
      for (const variant of ['soft','outline','ghost','solid']) {
        const button = IconButton({ icon: 'add', accessibilityLabel: 'Thêm', onPress: noop, variant, tone });
        const bg = style(button).backgroundColor;
        contrast(find(button, 'Icon').props.color, bg === 'transparent' ? c.surface : bg, 3);
      }
    }
    console.log(scheme + ' minimum tone contrast: ' + Math.min(...ratios).toFixed(2));
  });

  test(scheme + ' button variants override both legacy flags and pass contrast', () => {
    mode = scheme;
    const c = Colors[scheme];
    for (const [variant,bg] of Object.entries({ primary:c.primary, secondary:c.secondary, outline:c.surface,
      soft:c.primarySurface, ghost:'transparent', destructive:c.danger, destructiveSoft:c.dangerSurface })) {
      const node = BaseButton({ variant, label: 'Tìm tọa độ', secondary: true, destructive: true, onPress: noop, size: 'sm' });
      assert.equal(style(node).backgroundColor,bg);
      assert.ok(style(node).minHeight >= 48);
      contrast(style(find(node,'Text')).color, bg === 'transparent' ? c.surface : bg);
    }
  });

  test(scheme + ' legacy card and button colors and overrides', () => {
    mode = scheme;
    const c = Colors[scheme];
    for (const [flags,bg] of [[{},c.tint],[{secondary:true},c.surface],[{destructive:true,secondary:true},c.dangerSurface]]) {
      assert.equal(style(BaseButton({ ...flags, label:'X', onPress:noop })).backgroundColor,bg);
    }
    for (const tone of ['surface','subtle','success']) {
      const card = DriverCard({ tone, children:'X' });
      assert.equal(style(card).backgroundColor,c[tone]);
      assert.equal(style(card).padding,16);
      assert.equal(card.type,'View');
    }
    assert.equal(style(DriverCard({variant:'selected'})).borderWidth,2);
    assert.equal(style(DriverCard({variant:'hero', tone:'vehicle', style:{padding:3}})).padding,3);
  });
}

test('loading retains the label and blocks repeated presses', () => {
  let count = 0;
  const props = { label:'Gợi ý trạm sạc', icon:'flash', onPress:() => count++ };
  BaseButton(props).props.onPress();
  for (const flags of [{loading:true},{disabled:true}]) {
    const btn = BaseButton({ ...props,...flags });
    assert.equal(btn.props.disabled,true);
    assert.equal(btn.props.onPress,undefined);
    assert.ok(values(btn).includes(props.label));
    if (flags.loading) assert.ok(find(btn,'ActivityIndicator') && btn.props.accessibilityState.busy);
  }
  assert.equal(count,1);
});

test('icon target, selection cue, accessible label and disabled action', () => {
  const props = { icon:'heart', accessibilityLabel:'Bỏ yêu thích', selected:true, onPress:noop };
  const node = IconButton(props);
  assert.equal(node.props.accessibilityRole,'button');
  assert.equal(node.props.accessibilityLabel,props.accessibilityLabel);
  assert.equal(node.props.accessibilityState.selected,true);
  assert.equal(style(node).minWidth,48);
  assert.equal(style(node).minHeight,48);
  assert.ok(tree(node).some(item => item.props.name === 'checkmark-circle'));
  assert.equal(IconButton({...props,loading:true}).props.onPress,undefined);
});

test('missing metrics omit units while zero and formatted Vietnamese numbers survive', () => {
  for (const value of [undefined,null,' ',NaN]) {
    const content = values(MetricTile({label:'Pin',value,unit:'kWh'}));
    assert.ok(content.includes('—') && !content.includes('kWh'));
  }
  for (const value of [0,'60,48']) assert.ok(values(MetricTile({label:'Pin',value})).includes(value));
});

test('typography scale, tabular numbers, style precedence and legacy defaults', () => {
  assert.equal(Object.keys(tokens.textStyles).length,12);
  for (const [type,expected] of Object.entries(tokens.textStyles)) {
    const text = ThemedText({ type });
    assert.equal(style(text).lineHeight,expected.lineHeight);
    assert.equal(style(text).fontSize,expected.fontSize);
    assert.notEqual(text.props.allowFontScaling,false);
  }
  assert.deepEqual(style(ThemedText({type:'metric'})).fontVariant,['tabular-nums']);
  assert.equal(style(ThemedText({})).lineHeight,24);
  assert.equal(style(ThemedText({type:'title',style:{fontSize:19}})).fontSize,19);
});

test('input preserves editing callbacks and secure toggle, error takes priority over helper', () => {
  const state = [];
  let cursor = 0, focused = 0;
  const { BaseInput } = load('src/components/base/BaseInput.tsx', {react:{ useState(initial) {
    const i = cursor++;
    return [state[i] ?? initial, next => { state[i] = next; }];
  }}});
  const render = props => {
    cursor = 0;
    return BaseInput({label:'Mật khẩu', secureTextEntry:true, helperText:'Gợi ý', onFocus:()=>focused++,
      onSubmitEditing:noop, onChangeText:noop, ...props});
  };
  const node = render({});
  const input = find(node,'TextInput').props;
  assert.equal(input.onChangeText,noop);
  assert.equal(input.onSubmitEditing,noop);
  assert.equal(input.secureTextEntry,true);
  input.onFocus({});
  assert.equal(focused,1);
  assert.equal(style(tree(render({}))[2]).borderColor,Colors[mode].borderFocused);
  find(node,'Pressable').props.onPress();
  assert.equal(find(render({}),'TextInput').props.secureTextEntry,false);
  const error = render({disabled:true,errorText:'Lỗi'});
  assert.equal(find(error,'TextInput').props.editable,false);
  assert.ok(values(error).includes('Lỗi') && !values(error).includes('Gợi ý'));
});

test('chip announces selected and disabled; enhanced selection has a check', () => {
  const chip = ChoiceChip({label:'DC',tone:'chargingDC',selected:true,disabled:true,onPress:noop});
  assert.deepEqual(chip.props.accessibilityState,{selected:true,disabled:true});
  assert.equal(chip.props.onPress,undefined);
  assert.equal(find(chip,'Icon').props.name,'checkmark');
});

test('fixed header padding stays outside the scrollable viewport', () => {
  for (const tabScreen of [true,false]) {
    const screen = DriverScreen({title:'Sạc',fixedHeader:true,tabScreen});
    const scroll = find(screen,'ScrollView');
    const content = Object.assign({},...scroll.props.contentContainerStyle);
    assert.equal(React.Children.toArray(screen.props.children)[0].props.style.paddingBottom,12);
    assert.equal(content.paddingTop,4);
    assert.equal(content.paddingBottom ?? content.padding,tabScreen ? 16 : 32);
    assert.equal(screen.props.edges.includes('bottom'),!tabScreen);
  }
});

test('results keep retry opt-in and never invoke an action during render', () => {
  const { DriverResults, DriverEmpty } = load('src/components/base/DriverResults.tsx', {
    './BaseButton': { BaseButton },
    '@/src/constants/driverCopy': { DRIVER_COPY: { retry:'Thử lại', loading:'Đang tải', error:'Lỗi' } },
  });
  let calls = 0;
  const retry = () => calls++;
  assert.ok(find(DriverResults({status:'loading',retry}),'ActivityIndicator'));
  assert.equal(find(DriverResults({status:'error'}),BaseButton),undefined);
  const failed = DriverResults({status:'error',retry});
  assert.equal(calls,0);
  find(failed,BaseButton).props.onPress();
  assert.equal(calls,1);
  assert.ok(values(DriverEmpty({message:'Chưa có xe',icon:'car'})).includes('Chưa có xe'));
});

test('showcase stays isolated and can switch themes without persisting a preference', () => {
  let current = 'light';
  const state = { useState: initial => initial === 'light' ? [current, next => { current = next; }] : [initial,noop] };
  const preview = load('src/dev/DesignSystemShowcase.tsx', {
    react: state,
    '@/src/providers/ThemeProvider': { ThemeContext:{Provider:'LocalTheme'} },
    '@/src/components/layout/DriverScreen': {DriverScreen,DriverCard},
    ...Object.fromEntries(['BaseButton','BaseInput','ChoiceChip','IconButton','MetricTile','SectionHeader','StatusBadge','DriverResults']
      .map(name => ['@/src/components/base/' + name, { [name]:name, DriverEmpty:'DriverEmpty' }])),
  }).default;
  const light = preview();
  assert.equal(light.props.value.colorScheme,'light');
  find(light,DriverScreen).props.headerRight.props.onPress();
  assert.equal(preview().props.value.colorScheme,'dark');
  assert.equal(tree(light).filter(node => node.type === 'MetricTile').length,4);
});
