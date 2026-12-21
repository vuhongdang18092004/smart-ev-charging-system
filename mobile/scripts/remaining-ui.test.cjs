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
  Platform: { select: v => v.default }, StyleSheet: { create: v => v }, View: 'View', TextInput:'TextInput', Text:'Text', RefreshControl: 'RefreshControl',
  useWindowDimensions: () => dimensions, Switch: 'Switch', Pressable: 'Pressable',
};
const hooks = {
  useState: value => [typeof value === 'function' ? value() : value, noop], useRef: current => ({ current }), useEffect: fn => fn(),
  useMemo: fn => fn(), useCallback: fn => fn, useColorScheme: () => mode,
  useAuth: () => ({ state: { status: 'authenticated', user: { id: 'driver' } } }),
};
const mocks = {
  'react/jsx-runtime': require('react/jsx-runtime'), 'react-native': native, zod: require('zod'),
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icon' },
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
mocks['@/constants/theme'] = load('constants/theme.ts');
mocks['@/src/constants/theme'] = load('src/constants/theme.ts');
const tree = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(tree)] : [];
const all = (root, type) => tree(root).filter(n => n.type === type).map(n => n.props);
const find = (root, type) => all(root, type)[0];


mocks['@/src/constants/driverCopy'] = load('src/constants/driverCopy.ts');
mocks['@/src/lib/formatVnd'] = load('src/lib/formatVnd.ts');

const { AUTH_COPY } = mocks['@/src/constants/authCopy'] = load('src/constants/authCopy.ts');
const schemas = mocks['../schemas/authSchemas'] = feature('auth/schemas/authSchemas.ts');
const { ApiError, authErrorMessage } = mocks['@/src/lib/api/apiError'] = load('src/lib/api/apiError.ts');
const { statuses } = mocks['../constants'] = feature('membership/constants.ts');
mocks['../payment-state'] = feature('membership/payment-state.ts');
const text = root => all(root,'ThemedText').map(p=>[].concat(p.children).join('')).join(' ');
const flush = () => new Promise(resolve=>setImmediate(resolve));

function stateful() {
  let cursor = 0;
  const values = [];
  function useState(initial) {
    const i = cursor++;
    if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial;
    return [values[i], v => {values[i] = typeof v === 'function' ? v(values[i]) : v;}];
  }
  return { react:{...hooks,useState,useRef:v=>useState({current:v})[0]}, draw:fn=>{cursor=0;return fn();} };
}

test('article placeholder on missing and failed covers, new URI remains usable',()=>{
  const {react,draw} = stateful();
  const { ArticleImage } = feature('news/components/ArticleImage.tsx',{react});
  const image = uri=>draw(()=>ArticleImage({uri,label:'EV'}));
  assert.equal(image().type,'View');
  image('one').props.onThumbnailError();
  assert.equal(image('one').type,'View');
  assert.equal(image('two').props.uri,'two');
});

test('news keeps order, retries explicitly, adapts thumbnails and opens the requested slug',()=>{
  const posts = ['z','a'].map(id=>({id,slug:id,title:id.repeat(200),published_at:'2026-01-01'}));
  let resource, route, refresh=0;
  const { NewsScreen } = feature('news/screens/NewsScreen.tsx',{
    'expo-router':{useRouter:()=>({push:r=>{route=r;}})},
    '@/src/hooks/useApiResource':{useApiResource:()=>({resource,retry:()=>refresh++})},
  });
  for(const status of ['loading','error']){
    resource={status};
    assert.equal(find(NewsScreen(),'DriverResults').status,status);
  }
  resource={status:'ready',data:{content:[],total_pages:1}};
  assert.ok(find(NewsScreen(),'DriverEmpty'));
  resource.data.content=posts;
  for(mode of ['light','dark']) for(const width of [320,360,412]) for(const fontScale of [1,1.3,1.5]){
    dimensions={width,fontScale};
    const root=NewsScreen();
    const images=all(root,'ArticleImage');
    assert.deepEqual(images.map(i=>i.label),posts.map(p=>p.title));
    assert.equal(images[1].style.width,width<350||fontScale>=1.3?'100%':76);
    assert.ok(root.props.tabScreen && root.props.fixedHeader);
  }
  assert.equal(refresh,0);
  NewsScreen().props.refreshControl.props.onRefresh();
  assert.equal(refresh,1);
  all(NewsScreen(),'BaseButton').at(-1).onPress();
  assert.equal(route.params.slug,'a');
});

test('profile renders identity without truncating and dispatches only deliberate actions',()=>{
  const routes=[];
  const user={name:'Nguyễn '.repeat(32),email:'e'.repeat(120)+'@example.com'};
  let count=0;
  const {ProfileScreen}=feature('profile/screens/ProfileScreen.tsx',{
    'expo-router':{useRouter:()=>({push:r=>routes.push(r)})},
    '@/src/features/vehicles/constants':{VEHICLES_ROUTE:'/vehicles'},
    '@/src/providers/AuthProvider':{useAuth:()=>({state:{status:'authenticated',user},logout:()=>count++})},
    '@/src/features/auth/hooks/useAuthForm':{useAuthForm:()=>({submit:fn=>fn()})},
  });
  const root=ProfileScreen();
  assert.ok(text(root).includes(user.email) && text(root).includes(user.name));
  assert.equal(find(root,'ThemedText').children,'N');
  assert.equal(routes.length+count,0);
  all(root,'Pressable').forEach(p=>p.onPress());
  assert.deepEqual(routes,['/vehicles','/saved-trips','/favorites']);
  find(root,'BaseButton').onPress();
  assert.equal(count,1);
});

test('saved trip shows only endpoints and creation date without a restore action',()=>{
  const {SavedTripsScreen}=feature('trips/screens/SavedTripsScreen.tsx',{
    '@tanstack/react-query':{useQuery:()=>({data:[{id:'t',origin:'Huế',destination:'Hội An',created_at:'2026-05-05'}]})},
  });
  const root=SavedTripsScreen();
  assert.match(text(root),/Huế.*Hội An/);
  assert.ok(find(root,'StatusBadge').label);
  assert.equal(all(root,'BaseButton').length,0);
});

test('membership distinguishes missing quota, zero, active and expired VIP',()=>{
  const {MembershipOverview}=feature('membership/components/MembershipCard.tsx');
  const draw=member=>MembershipOverview({member:{membership_type:'FREE',free_quota_limit:10,...member}});
  assert.match(text(draw({})),/tiêu chuẩn/);
  assert.equal(find(draw({free_remaining:null}),'MetricTile').supportingText,undefined);
  assert.equal(find(draw({free_remaining:0}),'MetricTile').value,0);
  assert.match(text(draw({vip_expires_at:'2020-01-01'})),/đã hết hạn/);
  const vip=draw({membership_type:'VIP',vip_remaining:1,vip_quota_limit:20});
  assert.match(text(vip),/đang hoạt động/);
  assert.match(all(vip,'MetricTile')[1].supportingText,/19 \/ 20/);
});

test('VIP card shows server plan and serializes upgrade taps',async()=>{
  const {react,draw}=stateful();
  const orders=[],routes=[];
  const data={can_upgrade:true,free_remaining:0};
  const {VipScreen}=feature('membership/screens/VipScreen.tsx',{
    react,'../service':{membershipService:{create:noop}},
    '../hooks':{useMembership:()=>({data,refetch:async()=>({data})}),useVipPlan:()=>({data:{price_vnd:512345,bonus_quota:17,duration_days:28}})},
    'expo-router':{useRouter:()=>({replace:r=>routes.push(r)})},
    '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:noop,setQueryData:noop}),
      useMutation:()=>({mutateAsync:async()=>{orders.push(1);return {payment_id:'one'};}})},
  });
  const root=draw(VipScreen);
  assert.match(text(root),/512,345 VNĐ.*17 lượt.*28 ngày/);
  const press=find(root,'BaseButton').onPress;
  press();press();
  assert.ok(find(draw(VipScreen),'BaseButton').loading);
  await flush();
  assert.equal(orders.length,1);
  assert.equal(routes[0].params.id,'one');
});

test('payment badges require fulfillment for success across all server states',()=>{
  const {PaymentBadge}=feature('membership/components/PaymentBadge.tsx');
  for(const status of Object.keys(statuses)){
    const badge=PaymentBadge({order:{status}}).props;
    assert.notEqual(badge.tone,'success');
    if(status!=='PAID') assert.equal(badge.label,statuses[status]);
    else assert.match(badge.label,/đang xác nhận/);
  }
  assert.equal(PaymentBadge({order:{status:'PAID',fulfilled_at:'2026-02-01'}}).props.tone,'success');
});

test('payment history passes the original order to its badge and payment route',()=>{
  const order={payment_id:'p',status:'FAILED',order_code:8,description:'Gói VIP',amount_vnd:0,created_at:'2026-05-01'};
  let route;
  const {PaymentHistoryScreen}=feature('membership/screens/PaymentHistoryScreen.tsx',{
    '@tanstack/react-query':{useQuery:()=>({data:{content:[order],total_pages:1}})},
    'expo-router':{useRouter:()=>({push:r=>{route=r;}})},
  });
  const root=PaymentHistoryScreen();
  assert.equal(find(root,'PaymentBadge').order,order);
  assert.match(text(root),/Gói VIP.*0 VNĐ/);
  find(root,'Pressable').onPress();
  assert.equal(route.params.id,'p');
});

test('inline fields defer to login and registration schemas, password stays masked until tapped',()=>{
  const {AuthField}=feature('auth/components/AuthField.tsx');
  const invalid=(schema,value)=>AuthField({schema,value,attempted:true,invalid:'invalid'}).props.errorText;
  assert.equal(invalid(schemas.loginSchema.shape.email,'bad'),'invalid');
  assert.equal(invalid(schemas.loginSchema.shape.password,'a'),undefined);
  assert.equal(invalid(schemas.registrationSchema.shape.password,'a'),'invalid');
  assert.equal(invalid(schemas.registrationSchema.shape.password,'đ'.repeat(37)),'invalid');
  assert.equal(invalid(schemas.registrationSchema.shape.password,'a'.repeat(8)),undefined);
  const {react,draw}=stateful();
  const {BaseInput}=load('src/components/base/BaseInput.tsx',{react});
  const field=()=>draw(()=>BaseInput({label:'Password',secureTextEntry:true}));
  assert.equal(find(field(),'TextInput').secureTextEntry,true);
  find(field(),'Pressable').onPress();
  assert.equal(find(field(),'TextInput').secureTextEntry,false);
});

test('one OTP input supports paste, leading zeros, deletion and invalid code feedback',()=>{
  const {OtpInput}=feature('auth/components/OtpInput.tsx');
  let value;
  const fields=all(OtpInput({value:'',editable:true,onChange:s=>{value=s;}}),'TextInput');
  assert.equal(fields.length,1);
  fields[0].onChangeText('001234');
  assert.equal(value,'001234');
  fields[0].onChangeText('00123');
  assert.equal(schemas.verificationSchema.shape.otp.safeParse(value).success,false);
  assert.equal(authErrorMessage(new ApiError(400,'error.invalid-otp')),AUTH_COPY.invalidOtp);
});

test('challenge countdown respects configured cooldown and expires without sending',t=>{
  const {react,draw}=stateful();
  const now=100000;
  t.mock.timers.enable({apis:['Date','setInterval'],now});
  const config={OTP_LIFETIME_MS:300000,OTP_RESEND_DELAY_MS:60000};
  let mounted=false;
  const {useChallengeClock}=feature('auth/hooks/useChallengeClock.ts',{
    react:{...react,useEffect:f=>{if(!mounted){mounted=true;f();}}},
    '@/src/constants/config':config,'react-native':{AppState:{addEventListener:noop}},
  });
  const read=()=>draw(()=>useChallengeClock(now));
  assert.equal(read().resendIn,60);
  t.mock.timers.tick(60000);
  assert.deepEqual(read(),{resendIn:0,expiresIn:240});
  t.mock.timers.tick(240000);
  assert.equal(read().expiresIn,0);
});

test('forgot password uses identical neutral guidance and reset route for accepted requests',async()=>{
  const routes=[], sent=[];
  for(const email of ['first@example.com','second@example.com']){
    const {react,draw}=stateful();
    const {ForgotPasswordScreen}=feature('auth/screens/ForgotPasswordScreen.tsx',{
      react,'expo-router':{router:{replace:r=>routes.push(r)}},
      '../hooks/useAuthForm':{useAuthForm:()=>({submit:fn=>fn()})},
      '../services/authService':{authService:{forgot:async e=>sent.push(e)}},
      '../services/challengeStorage':{saveChallenge:async c=>assert.equal(c.kind,'reset')},
    });
    const root=draw(ForgotPasswordScreen);
    assert.match(find(root,'AuthHeading').description,/Nếu đủ điều kiện/);
    find(root,'AuthField').onChangeText(email);
    find(draw(ForgotPasswordScreen),'BaseButton').onPress();
    await flush();
  }
  assert.equal(sent.length,2);
  assert.deepEqual(routes,['/verify-otp','/verify-otp']);
});

test('returning from checkout resumes polling without granting success until fulfilled',async()=>{
  const {react,draw}=stateful();
  let foreground, options, opened=0, invalidations=0;
  const order={status:'PENDING',amount_vnd:10000,expires_at:'2026-01-01',checkout_url:'https://pay.payos.vn/test'};
  const {PaymentScreen}=feature('membership/screens/PaymentScreen.tsx',{
    react,
    'react-native':{...native,Linking:{openURL:async()=>opened++},
      AppState:{currentState:'active',addEventListener:(_,fn)=>{foreground=fn;}}},
    'expo-router':{useFocusEffect:f=>f(),useLocalSearchParams:()=>({id:'12345678-1234-4234-8234-123456789abc'})},
    '@tanstack/react-query':{useQuery:o=>{options=o;return {data:order};},
      useQueryClient:()=>({cancelQueries:noop,invalidateQueries:()=>invalidations++})},
  });
  const screen=PaymentScreen();
  const render=()=>draw(()=>screen.type(screen.props));
  render();
  all(render(),'BaseButton').find(b=>b.label==='Mở PayOS').onPress();
  assert.equal(opened,1);
  foreground('background');render();
  assert.equal(options.enabled,false);
  foreground('active');
  assert.equal(find(render(),'PaymentBadge').order.status,'PENDING');
  assert.equal(options.enabled,true);
  assert.equal(options.refetchIntervalInBackground,false);
  order.status='PAID';
  assert.equal(find(render(),'PaymentBadge').order.status,'PAID');
  assert.equal(invalidations,0);
  order.fulfilled_at='2026-01-01';
  assert.equal(render().type.name,'PaymentSuccess');
  assert.equal(invalidations,2);
});

test('AI disables input and send while waiting and preserves the draft',()=>{
  const {StationChatScreen}=feature('station-chat/screens/StationChatScreen.tsx',{
    'expo-router':{useRouter:()=>({})},
    '../constants/stationChatCopy':feature('station-chat/constants/stationChatCopy.ts'),
    '@tanstack/react-query':{useMutation:options=>{assert.equal(options.retry,false);return {isPending:true};}},
  });
  const root=StationChatScreen();
  const button=all(root,'IconButton').find(b=>b.icon==='send');
  assert.ok(button.disabled && button.loading && button.accessibilityLabel);
  assert.equal(find(root,'BaseInput').editable,false);
  assert.ok(all(root,'ChoiceChip').every(c=>c.disabled));
});
