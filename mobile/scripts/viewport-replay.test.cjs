const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

// Before: the discovery query and camera scheduling in this revision match Step 4.1.
// Run with MAP_BASELINE=1 to compare the exact same fixture with the previous implementation.
const baseline = process.env.MAP_BASELINE === '1';
const revision = 'ad527f08cdf53b08b26e21bee385b60e7803f632';

function load(file, mocks = {}, globals = {}) {
  const relative = 'src/features/maps/' + file;
  const input = baseline && /useViewportStations|StationDiscoveryScreen/.test(file)
    ? require('node:child_process').execFileSync('git',['show',revision+':mobile/'+relative],{encoding:'utf8'})
    : fs.readFileSync(path.resolve(__dirname,'..',relative),'utf8');
  const js = ts.transpileModule(input, {compilerOptions:{
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX,
  }}).outputText;
  const out = {};
  const resolve = id => mocks[id] ?? (['react/jsx-runtime','zod'].includes(id) ? require(id)
    : new Proxy({}, {get:(_,key)=>key}));
  Function('exports','require','__DEV__',...Object.keys(globals),js)(out,resolve,false,...Object.values(globals));
  return out;
}

function fixture() {
  const state = [], effects = [], timers = new Map(), pending = [], keys = new Set();
  const stats = {gets:0, duplicateKeys:0, canceled:0, failures:0, reused:0, screenRenders:0, arrays:0};
  const cache = new QueryClient({defaultOptions:{queries:{retry:false}}});
  let cursor, now = 0, observer, unsubscribe, dirty, props, result, lastArray, requestMode;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!state[i]) state[i] = [typeof initial === 'function' ? initial() : initial, value => {
        const next = typeof value === 'function' ? value(state[i][0]) : value;
        if (!Object.is(next,state[i][0])) { state[i][0] = next; dirty = true; }
      }];
      return state[i];
    },
    useRef(value) { return state[cursor++] ??= { current:value }; },
    useMemo(fn) { return fn(); },
    useCallback(fn) { return fn; },
    useEffect(fn,deps) {
      const i = cursor++;
      const prev = effects[i];
      if (prev && deps && deps.every((v,j)=>Object.is(v,prev.deps[j]))) return;
      prev?.cleanup?.();
      effects[i] = {deps,cleanup:fn()};
    },
  };
  const query = {useQueryClient:()=>cache, useQuery(options) {
    if (!observer) {
      observer = new QueryObserver(cache,options);
      unsubscribe = observer.subscribe(()=>{ dirty=true; });
    } else observer.setOptions(options);
    return observer.getCurrentResult();
  }};
  // Fixed station locations. Only the mock server clips by the requested bounding box.
  const stations = Array.from({length:11},(_,i)=>({id:String(i),lat:21.0285,lng:105.8542+i*0.004}));
  async function list(signal, params, criteria) {
    stats.gets++;
    const key = JSON.stringify([params,criteria]);
    if (keys.has(key)) stats.duplicateKeys++;
    keys.add(key);
    const content = stations.filter(s=>s.lat>=criteria.south && s.lat<=criteria.north &&
      s.lng>=criteria.west && s.lng<=criteria.east);
    if (requestMode === 'fail') { stats.failures++; throw Error('ERR_NETWORK'); }
    if (requestMode === 'hold') {
      signal.addEventListener('abort',()=>{stats.canceled++;},{once:true});
      await new Promise(resolve=>pending.push(resolve)); // deliberately return late, even if aborted
    }
    return {page:0,total_pages:content.length ? 1 : 0,total_elements:content.length,content};
  }
  const common = {react,'@tanstack/react-query':query,
    '../utils/distanceKm':load('utils/distanceKm.ts'),
    '@/src/features/stations/services/stationService':{stationService:{list}},
    '@/src/features/stations/utils/stationLocation':{hasStationCoordinates:s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng)}};
  const helpers = load('hooks/useViewportStations.ts',common);
  const { StationDiscoveryScreen } = load('screens/StationDiscoveryScreen.tsx',{
    ...common, 'expo-router':{useRouter:()=>({})},
    'react-native':{StyleSheet:{create:s=>s},View:'View',Pressable:'Pressable',Platform:{OS:'android'}},
    '@/constants/theme':{Colors:{light:{}}}, '@/hooks/use-color-scheme':{useColorScheme:()=> 'light'},
    '@/src/constants/theme':{spacing:{},sizing:{},radius:{}},
    '../utils/discoveryDiagnostics':{countDiscovery:()=>{}},
    '../hooks/useCurrentPosition':{useCurrentPosition:()=>({})},
    '../hooks/useViewportStations':{...helpers,useViewportStations(...args){
      result = helpers.useViewportStations(...args);
      return result;
    }},
  },{setTimeout:(fn,delay)=>{timers.set(fn,now+delay);return fn;},clearTimeout:fn=>timers.delete(fn)});
  async function flush() {
    do {
      cursor = 0; dirty = false;
      stats.screenRenders++;
      assert.ok(stats.screenRenders<150,'render loop');
      props = StationDiscoveryScreen().props.children[0].props;
      if (lastArray !== props.stations) { lastArray=props.stations; stats.arrays++; }
      await new Promise(resolve=>setImmediate(resolve));
    } while(dirty);
  }
  async function advance(ms) {
    now+=ms;
    for(const [fn,at] of timers) if(at<=now) { timers.delete(fn); fn(); }
    if(dirty) await flush();
  }
  return {stats, helpers, flush, advance,
    start:()=>props.onRegionStart?.(),
    async idle(region,delay=350) {
      const before=stats.gets;
      props.onRegionComplete(region);
      await flush();
      await advance(delay);
      if(delay>=350 && stats.gets===before && result.ready && result.isSuccess) stats.reused++;
    },
    mode(value) {requestMode=value;},
    result:()=>result,
    async release(){pending.splice(0).forEach(fn=>fn());await new Promise(resolve=>setImmediate(resolve));if(dirty)await flush();},
    close(){unsubscribe?.();effects.forEach(e=>e.cleanup?.());cache.clear();},
  };
}

test('replay initial bounds, small pan, interrupted settles, zoom, return, late abort and network error',async t=>{
  const f=fixture();
  t.after(()=>f.close());
  const region=(offset,span=0.32)=>({...f.helpers.initialRegion,longitude:105.8542+offset,
    latitudeDelta:span,longitudeDelta:span/2});
  await f.flush();
  await f.idle(region(0));
  const opened=f.stats.gets;
  await f.idle(region(0.005));
  for(const x of [0.11,0.22,0.33]) {
    await f.idle(region(x),100);
    f.start();
    await f.advance(300);
  }
  const duringPan=f.stats.gets-opened;
  await f.idle(region(0.46));
  await f.idle(region(0.46,0.08));
  await f.idle(region(0.46,0.7));
  const zoomed=f.stats.gets;
  await f.idle(region(0.465,0.7));
  const edgePan=f.stats.gets-zoomed;
  await f.idle(region(0));
  f.mode('hold');
  await f.idle(region(1));
  const retained=f.result().stations.length;
  f.mode('fail');
  await f.idle(region(1.5));
  await f.release();
  const afterError=f.result().stations.length;
  assert.equal(f.result().isError,true);
  f.mode('ok');
  await f.idle(region(0));
  t.diagnostic(JSON.stringify({...f.stats,opened,duringPan,edgePan,retained,afterError,final:f.result().visible.length}));
  assert.equal(f.stats.canceled,1);
  assert.equal(f.result().visible.length,11);
  assert.equal(retained,11);
  assert.equal(afterError,11);
  if(!baseline) {
    assert.equal(opened,1);
    assert.equal(duringPan,0);
    assert.equal(edgePan,0);
    assert.equal(f.stats.duplicateKeys,0);
  }
});
