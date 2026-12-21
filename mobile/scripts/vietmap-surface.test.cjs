const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

function load(file, mocks, globals) {
  const filename = path.resolve(__dirname, '../src/features/maps', file);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const output = {};
  const resolve = id => id === 'react/jsx-runtime' ? require(id) : mocks[id] ?? assert.fail('Unexpected import ' + id);
  Function('exports', 'require', ...Object.keys(globals), source)(output, resolve, ...Object.values(globals));
  return output;
}

const nodes = el => React.isValidElement(el) ? [el, ...React.Children.toArray(el.props.children).flatMap(nodes)] : [];

function setup({ configured = true, dev = true, mode = 'light' } = {}) {
  const logs = [], timers = new Map(), refs = [], effects = [];
  let status = 'loading', slot, nativeLog;
  const record = (...values) => logs.push(values);
  const globals = {
    __DEV__: dev, console: { warn: record, info: record },
    setTimeout: (fn, ms) => { timers.set(fn, ms); return fn; },
    clearTimeout: fn => timers.delete(fn),
    requestAnimationFrame: fn => { timers.set(fn,16); return fn; },
    cancelAnimationFrame: fn => timers.delete(fn),
  };
  const react = {
    useRef(value) { return refs[slot++] ??= { current:value }; },
    useEffect(fn, deps) {
      const i = slot++;
      const prev = effects[i];
      if (prev && deps.every((v,index) => prev.deps[index] === v)) return;
      prev?.cleanup?.();
      effects[i] = { deps,cleanup:fn() };
    },
  };
  const config = load('config/vietmap.ts',{}, {process:{env:{EXPO_PUBLIC_VIETMAP_TILE_KEY:configured ? ' test/key ' : ' '}}});
  const { VietMapSurface, useAnnotationBitmap } = load('components/VietMapSurface.native.tsx',{
    react,
    'react-native': { Platform:{OS:'android'},PixelRatio:{get:()=>2.5},StyleSheet:{create:x=>x,absoluteFill:{}},
      View:'View',ActivityIndicator:'Spinner' },
    '@vietmap/vietmap-gl-react-native': { Logger:{setLogCallback:fn=>{nativeLog=fn;}},MapView:'Map' },
    '@/hooks/use-color-scheme': { useColorScheme:()=>mode },
    '@/constants/theme': { Colors:{[mode]:{tint:mode}} },
    '@/src/components/base/DriverResults': {DriverEmpty:'Empty'},
    '@/src/components/base/BaseButton': {BaseButton:'Button'},
    '@/src/constants/theme': {spacing:{lg:16,sm:8},sizing:{touch:48}},
    '../config/vietmap':config,
    '../utils/mapDiagnostics':load('utils/mapDiagnostics.ts',{},globals),
  },globals);
  const setStatus = next => { status = next; };
  function render(props = {}) {
    slot = 0;
    const root = VietMapSurface({status,setStatus,...props});
    const tree = nodes(root);
    const find = type => tree.find(e=>e.type===type)?.props;
    assert.ok(tree.filter(e=>e.type==='Map').length <= 1);
    return { root, map:find('Map'), empty:find('Empty'), spinner:find('Spinner') };
  }
  const annotation = (appearance, onRefresh) => {
    slot = 0;
    return useAnnotationBitmap(appearance, onRefresh);
  };
  return {logs,timers,render,annotation,nativeLog,unmount:()=>effects.forEach(e=>e.cleanup?.())};
}

for (const mode of ['light','dark']) test(mode + ' discovery keeps timer stable and forwards bounds only after map ready', () => {
  const {render,timers,logs} = setup({mode});
  const events = [];
  const props = {onBounds: value=>events.push(value)};
  const { map, spinner, root } = render(props);
  root.props.onLayout({nativeEvent:{layout:{width:360,height:600}}});
  assert.equal(spinner.color,mode);
  assert.equal(map.mapStyle.split('?')[0],'https://maps.vietmap.vn/maps/styles/tm/style.json');
  assert.equal(new URL(map.mapStyle).searchParams.get('apikey'),'test/key');
  assert.ok(map.zoomEnabled && map.scrollEnabled && map.logoEnabled && map.attributionEnabled);
  const [timer] = timers.keys();
  map.onWillStartLoadingMap();
  map.onDidFinishLoadingStyle();
  const bounds = {properties:{visibleBounds:[[106,22],[105,21]]}};
  map.onRegionDidChange(bounds);
  render(props);
  assert.deepEqual(events,[]);
  assert.equal(timers.get(timer),20000);
  map.onDidFinishLoadingMap();
  render(props).map.onRegionDidChange(bounds);
  assert.deepEqual(events,[bounds.properties.visibleBounds]);
  assert.equal(timers.size,0);
  assert.equal(logs.filter(([msg])=>msg.includes('MapView mounted')).length,1);
  assert.ok(!JSON.stringify(logs).includes('test/key'));
});

for (const reason of ['native','timeout']) test(reason + ' failure unmounts the map and waits for manual retry', () => {
  const { render,logs,timers,unmount } = setup();
  const { map } = render();
  if (reason === 'native') map.onDidFailLoadingMap();
  else [...timers.keys()][0]();
  const failed = render();
  assert.equal(failed.map,undefined);
  assert.equal(timers.size,0);
  assert.equal(failed.empty.title,'Không tải được bản đồ VietMap.');
  assert.ok(logs.some(([msg])=>msg.includes(reason)));
  assert.equal(render().map,undefined);
  failed.empty.action.props.onPress();
  assert.equal(render().map.mapStyle,map.mapStyle);
  assert.equal(timers.size,1);
  unmount();
  assert.equal(timers.size,0);
});

test('missing key is distinct from load failure and never starts the map or timer',()=>{
  const {render,timers}=setup({configured:false});
  const {empty,map}=render();
  assert.equal(map,undefined);
  assert.equal(empty.action,undefined);
  assert.match(empty.title,/Chưa cấu hình/);
  assert.equal(timers.size,0);
});

test('trip keeps attribution offset, Android logo scaling and no release diagnostics',()=>{
  const {render,logs,nativeLog}=setup({dev:false});
  const {map}=render({ornamentBottom:80});
  assert.equal(map.logoPosition.bottom,100);
  assert.equal(map.attributionPosition.bottom,80);
  assert.equal(map.onDidFinishLoadingStyle,undefined);
  map.onDidFailLoadingMap();
  assert.ok(nativeLog({message:'style?apikey=private',level:'error'}));
  assert.deepEqual(logs,[]);
});

test('SDK warnings expose safe categories without URLs, credentials, tags or per-tile spam',()=>{
  const {nativeLog,logs}=setup();
  const warn = message => nativeLog({message,tag:'private',level:'warning'});
  for(let i=0;i<30;i++) assert.ok(warn('tile https://example.invalid/'+i+'?apikey=private HTTP 429'));
  assert.equal(logs.length,1);
  assert.equal(logs[0][1].status,'429');
  for(const [message,category] of [['UnknownHostException','dns'],['SSL handshake','tls'],['timeout','timeout'],
    ['style parse failed','decode'],['invalid API key','authorization'],['quota exceeded','quota']]) {
    warn(message+' token=private');
    assert.equal(logs.at(-1)[1].category,category);
  }
  assert.doesNotMatch(JSON.stringify(logs),/private|example|apikey|https/);
});

test('changing annotation children leaves the discovery map mounted and motion callbacks intact',()=>{
  const {render,logs,unmount}=setup();
  let starts=0;
  const props={onBounds:()=>{},onRegionStart:()=>{starts++;}};
  const first=render(props).map;
  assert.equal(first.onRegionWillChange,undefined);
  first.onDidFinishLoadingMap();
  for(const ids of [['a','b'],['b','a'],['b'],[],['c']]) {
    const children=ids.map(id=>React.createElement('Annotation',{id,key:id}));
    const {map}=render({...props,children});
    assert.equal(map.mapStyle,first.mapStyle);
    assert.deepEqual(map.children.map(n=>n.key),ids);
    map.onRegionWillChange();
  }
  assert.equal(starts,5);
  assert.equal(logs.filter(([msg])=>msg.endsWith('MapView mounted')).length,1);
  assert.equal(logs.filter(([msg])=>msg.endsWith('MapView unmounted')).length,0);
  unmount();
  assert.equal(logs.filter(([msg])=>msg.endsWith('MapView unmounted')).length,1);
});

test('bitmap refresh is driven by appearance only and pending frames cancel on unmount',()=>{
  const {annotation,timers,unmount}=setup();
  let refreshes=0, reports=0;
  const report=()=>{reports++;};
  annotation('normal',report).current={refresh:()=>{refreshes++;}};
  for(let i=0;i<30;i++) annotation('normal',report);
  assert.equal(timers.size,0);
  annotation('selected',report);
  assert.equal(timers.size,1);
  const [frame]=timers.keys();
  timers.delete(frame);
  frame();
  assert.equal(refreshes,1);
  assert.equal(reports,1);
  annotation('selected',report);
  assert.equal(timers.size,0);
  annotation('normal',report);
  unmount();
  assert.equal(timers.size,0);
});
