import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../app/src/main/assets/remote.html',import.meta.url),'utf8');
const code=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const BASE='https://jam-masjid-relay.donyfar90.workers.dev';
const SECRET='pm_'+'ab'.repeat(32);
const HASH='ab'.repeat(32);
const state=()=>({ok:true,online:true,config:{mosque:'Masjid Uji',announcement:'Lama'},pending:null});
function fixture(saved=null,{reject=false,frameStyle,online=true,networkError=false,config={},inviteStatus=200,inviteLostReply=false}={}) {
  let stored=saved, redeemed=false;
  let simulatedOnline=online, simulatedNetworkError=networkError;
  const nodes=new Map(), calls=[], listeners={};
  const get=id=>{
    if(!nodes.has(id)) {const classes=new Set();nodes.set(id,{value:'',textContent:'',hidden:id==='onlinePanel'||id==='cloudConnBadge',disabled:false,style:{},classList:{toggle(c,on){on?classes.add(c):classes.delete(c);},contains(c){return classes.has(c);}},setAttribute(){},removeAttribute(){},addEventListener(){},querySelectorAll(){return [];}});}
    return nodes.get(id);
  };
  const storage=new Map(), window={RemotCloud:{
    load:()=>JSON.stringify(stored||{}),newPairing:()=>JSON.stringify({secret:SECRET,hash:HASH}),
    save:(base,secret)=>{stored={base,secret};return true;},forget:()=>{stored=null;}
  },addEventListener(name,fn){listeners[name]=fn;}};
  const fetchMock=async(url,options={})=>{
    calls.push({url,options});
    if(url.endsWith('/api/config')&&options.method==='POST') return new Response(JSON.stringify({ok:true}));
    if(url.endsWith('/api/pair')) return new Response(JSON.stringify({paired:true,mosque:'Masjid Uji',cloudPairPending:true}));
    if(url.endsWith('/remote/redeem')) {
      if(inviteStatus===200) {redeemed=true;if(inviteLostReply)throw new Error('Network unavailable');}
      return new Response(JSON.stringify(inviteStatus===200?{ok:true,masjid:'Masjid Uji'}:{ok:false,error:'Undangan ditolak'}),{status:inviteStatus});
    }
    if(url.endsWith('/remote/state')) { if(simulatedNetworkError)throw new Error('Network unavailable');const data=state();data.online=simulatedOnline; if(frameStyle!==undefined)data.config.frameStyle=frameStyle; Object.assign(data.config,config); return new Response(JSON.stringify(reject&&!redeemed?{ok:false,error:'Token tidak valid'}:data),{status:reject&&!redeemed?401:200}); }
    if(url.endsWith('/remote/update')) return new Response(JSON.stringify({ok:true,id:'update-1'}),{status:202});
    throw Error('Unexpected request '+url);
  };
  const ctx=vm.createContext({window,document:{getElementById:get,addEventListener(name,fn){listeners[name]=fn;}},location:{protocol:'http:',hostname:'remote.smartmasjid.local',search:''},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},URL,URLSearchParams,AbortController,fetch:fetchMock,
    // Timers are inert in the tests; immediate commits are flushed explicitly.
    setTimeout:()=>1,clearTimeout:()=>{},console});
  vm.runInContext(code,ctx);
  vm.runInContext('loadAllConfig = async()=>{};',ctx);
  return {get,calls,storage,ctx,listeners,setOnline:v=>{simulatedOnline=v;},setNetworkError:v=>{simulatedNetworkError=v;},stored:()=>stored,pair:()=>vm.runInContext('pairDevice()',ctx)};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('default URL; LAN pairing sends hash only; approval persists app credential and opens Online',async()=>{
  const f=fixture();
  assert.equal(f.get('cloudUrl').value,BASE);
  f.get('baseUrl').value='http://192.168.1.50:8081'; f.get('pairingPin').value='1234';
  await f.pair(); await settle();
  const local=f.calls.find(c=>c.url.endsWith('/api/pair'));
  assert.deepEqual(JSON.parse(local.options.body),{pin:'1234',cloudHash:HASH});
  assert.ok(!local.options.body.includes(SECRET));
  assert.equal(f.calls.find(c=>c.url.endsWith('/remote/state')).options.headers.Authorization,'Bearer '+SECRET);
  assert.deepEqual(f.stored(),{base:BASE,secret:SECRET});
  assert.equal(f.get('onlinePanel').hidden,false);
  assert.ok(![...f.storage.values()].includes(SECRET));
});
test('stored access reconnects automatically after reopening',async()=>{
  const f=fixture({base:BASE,secret:SECRET}); await settle();
  assert.equal(f.get('onlinePanel').hidden,false);
  assert.equal(f.get('cloudTV').textContent,'TV online');
  assert.equal(f.get('connBadge').hidden,true);
  assert.equal(f.get('cloudConnBadge').hidden,false);
  assert.equal(f.get('cloudConnBadge').textContent,'Online: TV terhubung');
  assert.equal(f.get('cloudConnBadge').classList.contains('connected'),true);
  assert.equal(f.calls[0].url,BASE+'/remote/state');
  assert.equal(f.get('cloudToken').value,'');
});
test('revoked access clears private credential and asks for pairing again',async()=>{
  const f=fixture({base:BASE,secret:SECRET},{reject:true}); await settle();
  assert.equal(f.stored(),null);
  assert.equal(f.get('cloudTV').textContent,'Akses ditolak');
  assert.equal(f.get('cloudConnBadge').textContent,'Online: akses ditolak');
  assert.equal(f.get('cloudConnBadge').classList.contains('connected'),false);
  assert.equal(f.get('cloudEditor').hidden,true);
});

test('frame controls are enabled only when TV supports it, and online payload contains only selected field',async()=>{
  const old=fixture({base:BASE,secret:SECRET}); await settle();
  assert.equal(old.get('c_frameStyle').disabled,true);
  const f=fixture({base:BASE,secret:SECRET},{frameStyle:'modern'}); await settle();
  assert.equal(f.get('c_frameStyle').value,'modern');
  assert.equal(f.get('c_frameStyle').disabled,false);
  f.get('c_frameStyle').value='heritage';
  await vm.runInContext('sendCloud()',f.ctx);
  const update=f.calls.find(c=>c.url.endsWith('/remote/update'));
  assert.deepEqual(JSON.parse(update.options.body),{patch:{frameStyle:'heritage'},base:{frameStyle:'modern'}});
});

test('online badge is independent of failed local pairing and follows the chosen tab',async()=>{
 const f=fixture({base:BASE,secret:SECRET});await settle();
 vm.runInContext("setConnectedBadge(false,'Wi-Fi lokal: tidak terhubung')",f.ctx);
 assert.equal(f.get('connBadge').hidden,true);
 assert.equal(f.get('cloudConnBadge').textContent,'Online: TV terhubung');
 vm.runInContext("setMode('local')",f.ctx);
 assert.equal(f.get('connBadge').hidden,false);
 assert.equal(f.get('cloudConnBadge').hidden,true);
 vm.runInContext("setMode('online')",f.ctx);await settle();
 assert.equal(f.get('connBadge').hidden,true);
 assert.equal(f.get('cloudConnBadge').hidden,false);
 assert.equal(f.get('cloudConnBadge').textContent,'Online: TV terhubung');
 assert.match(html,/\.badge-status\[hidden\]\s*\{\s*display:\s*none\s*!important/);
});

test('online badge distinguishes TV offline, lost internet and reconnect without forgetting credentials',async()=>{
 const f=fixture({base:BASE,secret:SECRET},{online:false});await settle();
 assert.equal(f.get('cloudTV').textContent,'TV offline');
 assert.equal(f.get('cloudConnBadge').textContent,'Online: Worker aktif, TV offline');
 assert.equal(f.get('cloudConnBadge').classList.contains('connected'),false);
 f.setNetworkError(true);await vm.runInContext('pollCloud()',f.ctx);
 assert.equal(f.get('cloudConnBadge').textContent,'Online: koneksi terputus');
 assert.deepEqual(f.stored(),{base:BASE,secret:SECRET});
 f.setNetworkError(false);f.setOnline(true);await vm.runInContext('pollCloud()',f.ctx);
 assert.equal(f.get('cloudConnBadge').textContent,'Online: TV terhubung');
 assert.equal(f.get('cloudConnBadge').classList.contains('connected'),true);
 vm.runInContext('forgetCloud()',f.ctx);
 assert.equal(f.get('cloudConnBadge').textContent,'Online: belum terhubung');
 assert.equal(f.get('cloudConnBadge').classList.contains('connected'),false);
});

test('approved key survives closing app, offline launch and Android resume without PIN or new pairing',async()=>{
  const first=fixture();
  first.get('baseUrl').value='http://192.168.1.50:8081';first.get('pairingPin').value='1234';
  await first.pair();await settle();
  const f=fixture(first.stored(),{networkError:true});await settle();
  assert.deepEqual(f.stored(),{base:BASE,secret:SECRET});
  assert.equal(f.get('cloudTV').textContent,'Offline — mencoba kembali');
  f.setNetworkError(false);
  vm.runInContext('window.onRemoteResume(null)',f.ctx);await settle();
  assert.equal(f.get('cloudTV').textContent,'TV online');
  assert.ok(f.calls.every(c=>c.url.endsWith('/remote/state')&&c.options.headers.Authorization==='Bearer '+SECRET));
  f.setNetworkError(true);f.listeners.visibilitychange();await settle();
  assert.deepEqual(f.stored(),{base:BASE,secret:SECRET});
  f.setNetworkError(false);f.listeners.online();await settle();
  assert.equal(f.get('cloudTV').textContent,'TV online');
});
const fullConfig={configVersion:2,videoVersion:1,mosque:'Masjid Uji',location:'Surabaya',slideDuration:15,infoSlideDuration:12,
  fridayMode:'auto',youtube:'',backgroundUrl:'',scheduleMode:'auto',latitude:-7.2575,longitude:112.7521,timezone:7,hijriOffset:0,
  times:['04:05','05:23','11:44','15:07','17:57','19:11'],iq:['15','0','10','10','5','10'],offsets:['2','0','2','2','2','2'],
  kasAwal:100000,kasMasuk:5000,kasKeluar:2000,kasNote:'Kas',barangTinggal:'',barangInfo:'',kehilanganList:'',kehilanganInfo:'',refreshNonce:''};
test('all non-media settings load online and only dirty fields are sent with correct JSON types',async()=>{
  const f=fixture({base:BASE,secret:SECRET},{frameStyle:'modern',config:fullConfig});await settle();
  assert.equal(f.get('cloudExtended').hidden,false);
  assert.equal(f.get('c_t0').value,'04:05');
  assert.equal(f.get('c_iq1').disabled,true);
  assert.equal(f.get('c_kasAwal').value,'100000');
  f.get('c_t0').value='04:10';f.get('c_kasMasuk').value='7000';f.get('c_barangTinggal').value='Payung';
  await vm.runInContext('sendCloud()',f.ctx);
  const body=JSON.parse(f.calls.findLast(c=>c.url.endsWith('/remote/update')).options.body);
  assert.deepEqual(body,{patch:{times:['04:10','05:23','11:44','15:07','17:57','19:11'],kasMasuk:7000,barangTinggal:'Payung'},
    base:{times:fullConfig.times,kasMasuk:5000,barangTinggal:''}});
});
test('old TV keeps legacy online settings; refresh is a dedicated queued command on new TV',async()=>{
  const old=fixture({base:BASE,secret:SECRET});await settle();
  assert.equal(old.get('cloudExtended').hidden,true);
  assert.equal(old.get('cloudReload').hidden,true);
  const f=fixture({base:BASE,secret:SECRET},{frameStyle:'modern',config:fullConfig});await settle();
  assert.equal(f.get('cloudReload').hidden,false);
  await vm.runInContext('sendCloud({reload:true})',f.ctx);
  const {patch,base}=JSON.parse(f.calls.findLast(c=>c.url.endsWith('/remote/update')).options.body);
  assert.deepEqual(Object.keys(patch),['refreshNonce']);assert.ok(patch.refreshNonce);assert.deepEqual(base,{refreshNonce:''});
});
test('server refreshes untouched inputs while preserving unsaved edits and pairing',async()=>{
  const config={...fullConfig};const f=fixture({base:BASE,secret:SECRET},{frameStyle:'modern',config});await settle();
  f.get('c_kasMasuk').value='8000';config.kasAwal=120000;
  await vm.runInContext('pollCloud()',f.ctx);
  assert.equal(f.get('c_kasAwal').value,'120000');assert.equal(f.get('c_kasMasuk').value,'8000');
});

test('Serambi settings are version-gated and only changed text and selected frame leave remote',async()=>{
  const old=fixture({base:BASE,secret:SECRET},{frameStyle:'modern',config:fullConfig});await settle();
  assert.equal(old.get('c_signageFields').hidden,true);
  assert.equal(old.get('c_donasiRekening').disabled,true);
  const config={...fullConfig,signageVersion:1,donasiRekening:'',nasihatIsi:'Pesan awal',kasPeriode:''};
  const f=fixture({base:BASE,secret:SECRET},{frameStyle:'modern',config});await settle();
  assert.equal(f.get('c_signageFields').hidden,false);
  assert.equal(f.get('c_nasihatIsi').value,'Pesan awal');
  f.get('c_frameStyle').value='serambi';f.get('c_donasiRekening').value='Rekening resmi';
  await vm.runInContext('sendCloud()',f.ctx);
  const {patch,base}=JSON.parse(f.calls.findLast(c=>c.url.endsWith('/remote/update')).options.body);
  assert.deepEqual(patch,{frameStyle:'serambi',donasiRekening:'Rekening resmi'});
  assert.deepEqual(base,{frameStyle:'modern',donasiRekening:''});
});

test('fullscreen and kajian controls are gated by TV capability; online sends only changed fields',async()=>{
  const old=fixture({base:BASE,secret:SECRET},{frameStyle:'classic',config:{...fullConfig,signageVersion:1}});await settle();
  assert.equal(old.get('c_fullInfoControls').hidden,true);
  assert.equal(old.get('c_infoLayout').disabled,true);
  const config={...fullConfig,signageVersion:1,fullscreenVersion:1,infoLayout:'panel',kajianAgenda:''};
  const f=fixture({base:BASE,secret:SECRET},{frameStyle:'classic',config});await settle();
  assert.equal(f.get('c_fullInfoControls').hidden,false);
  assert.equal(f.get('c_infoLayout').value,'panel');
  f.get('c_infoLayout').value='fullscreen';
  f.get('c_kajianAgenda').value='Ahad | Subuh | Ustadz | Kajian';
  await vm.runInContext('sendCloud()',f.ctx);
  const {patch,base}=JSON.parse(f.calls.findLast(c=>c.url.endsWith('/remote/update')).options.body);
  assert.deepEqual(patch,{infoLayout:'fullscreen',kajianAgenda:'Ahad | Subuh | Ustadz | Kajian'});
  assert.deepEqual(base,{infoLayout:'panel',kajianAgenda:''});
});

test('local fullscreen settings are saved to TV only when its new capability is present',async()=>{
  const f=fixture();
  f.get('baseUrl').value='http://192.168.1.50:8081';
  f.get('pairingPin').value='1234';
  const setup=(version)=>vm.runInContext('fillConfigForm('+JSON.stringify({frameStyle:'classic',displayMode:'auto',fullscreenVersion:version,infoLayout:'panel',kajianAgenda:''})+')',f.ctx);
  const send=async()=>{
    for(const id of ['latitude','longitude','timezone'])f.get(id).value=String(f.get(id).value);
    f.get('infoLayout').value='fullscreen';f.get('kajianAgenda').value='Ahad | Subuh | Ustadz | Kajian';
    await vm.runInContext('saveAllConfig()',f.ctx);
    return JSON.parse(f.calls.findLast(c=>c.url.endsWith('/api/config')).options.body);
  };
  setup(0);assert.equal(f.get('fullInfoControls').hidden,true);
  let data=await send();assert.equal(Object.hasOwn(data,'infoLayout'),false);
  setup(1);assert.equal(f.get('fullInfoControls').hidden,false);
  data=await send();assert.equal(data.infoLayout,'fullscreen');assert.equal(data.kajianAgenda,'Ahad | Subuh | Ustadz | Kajian');
});

const INVITE='JR-01234567-89ABCDEF-01234567-89ABCDEF';
test('online invitation sends only the hash, saves a permanent private credential and reconnects after restart',async()=>{
  const f=fixture(null,{reject:true});
  f.get('remoteInviteCode').value=INVITE;
  await vm.runInContext('redeemRemoteInvite()',f.ctx);await settle();
  const call=f.calls.find(c=>c.url.endsWith('/remote/redeem'));
  assert.equal(call.url,BASE+'/remote/redeem');
  assert.deepEqual(JSON.parse(call.options.body),{code:INVITE,hash:HASH});
  assert.ok(!call.options.headers.Authorization.includes(SECRET));
  assert.deepEqual(f.stored(),{base:BASE,secret:SECRET});
  assert.equal(f.get('remoteInviteCode').value,'');
  assert.equal(f.get('onlinePanel').hidden,false);
  assert.equal(f.get('cloudTV').textContent,'TV online');
  assert.ok(!f.calls.some(c=>c.url.includes('/api/pair')));
  assert.ok(![...f.storage.values()].includes(SECRET));
  const reopened=fixture(f.stored());await settle();
  assert.equal(reopened.get('cloudTV').textContent,'TV online');
});
test('invalid/expired invite never overwrites earlier credentials; no activation code accepted',async()=>{
  const f=fixture(null,{reject:true,inviteStatus:401});
  f.get('remoteInviteCode').value='JM-1111-2222-3333-4444-5555';
  await vm.runInContext('redeemRemoteInvite()',f.ctx);
  assert.equal(f.calls.length,0);
  f.get('remoteInviteCode').value=INVITE;
  await vm.runInContext('redeemRemoteInvite()',f.ctx);
  assert.equal(f.stored(),null);
  assert.match(f.get('remoteInviteStatus').textContent,/kedaluwarsa/);
  const existing=fixture({base:BASE,secret:SECRET});await settle();
  existing.get('remoteInviteCode').value=INVITE;
  await vm.runInContext('redeemRemoteInvite()',existing.ctx);
  assert.ok(!existing.calls.some(c=>c.url.endsWith('/remote/redeem')));
  assert.deepEqual(existing.stored(),{base:BASE,secret:SECRET});
});
test('lost redemption response recovers the same registered phone without LAN or second invitation',async()=>{
  const f=fixture(null,{reject:true,inviteLostReply:true});
  f.get('remoteInviteCode').value=INVITE;
  await vm.runInContext('redeemRemoteInvite()',f.ctx);await settle();
  assert.deepEqual(f.stored(),{base:BASE,secret:SECRET});
  assert.equal(f.calls.filter(c=>c.url.endsWith('/remote/redeem')).length,1);
  assert.equal(f.get('cloudTV').textContent,'TV online');
});

test('Ramadan editor loads its own plan and queues only its field, not regular settings',async()=>{
 const f=fixture({base:BASE,secret:SECRET},{config:{configVersion:2,ramadanVersion:1,ramadanPlan:''}});
 await settle();
 await vm.runInContext("ramLoad('online')",f.ctx);
 assert.equal(f.get('ram_online_form').hidden,false);
 f.get('ram_online_enabled').checked=true;f.get('ram_online_start').value='2027-02-08';
 f.get('ram_online_name').value='Ustadz Uji';f.get('ram_online_time0').value='04:12';
 await vm.runInContext("ramSave('online')",f.ctx);
 const u=f.calls.filter(c=>c.url.endsWith('/remote/update')).at(-1);
 const body=JSON.parse(u.options.body);
 assert.deepEqual(Object.keys(body.patch),['ramadanPlan']);assert.deepEqual(body.base,{ramadanPlan:''});
 const plan=JSON.parse(body.patch.ramadanPlan);assert.equal(plan.enabled,true);assert.equal(plan.rows[0].name,'Ustadz Uji');assert.equal(plan.rows[0].times[0],'04:12');
 assert.match(f.get('ram_online_status').textContent,/antrean/);
});
test('Ramadan editor refuses an older TV rather than writing unsupported fields',async()=>{
 const f=fixture({base:BASE,secret:SECRET},{config:{configVersion:2}});
 await settle();await vm.runInContext("ramLoad('online')",f.ctx);
 assert.equal(f.get('ram_online_form').hidden,true);assert.match(f.get('ram_online_status').textContent,/Perbarui APK TV/);
 assert.equal(f.calls.some(c=>c.url.endsWith('/remote/update')),false);
});


test('automatic whole-month reset preserves tarawih, event, image and legacy settings',async()=>{
 const p=JSON.parse(JSON.stringify(Array.from({length:30},()=>({times:Array(8).fill(''),name:'',theme:'',kind:'Kultum Tarawih',eventTime:'',photo:'',photoType:'portrait'}))));
 p[0].times=['04:12','04:22','05:40','12:01','15:10','18:05','19:15','19:35'];
 p[0].name='Ustadz Uji';p[0].eventTime='20:00';p[0].photo='a'.repeat(32)+'.jpg';p[29].times[0]='04:10';
 const raw=JSON.stringify({enabled:true,start:'2027-02-08',days:30,mode:'calendar',duration:15,countdown:true,imsakOffset:10,rows:p});
 const f=fixture({base:BASE,secret:SECRET},{config:{configVersion:2,ramadanVersion:1,ramadanPlan:raw}});
 await settle();await vm.runInContext("ramLoad('online')",f.ctx);
 f.ctx.confirm=()=>false;vm.runInContext("ramAutoMonth('online')",f.ctx);
 assert.equal(f.get('ram_online_time0').value,'04:12');
 f.ctx.confirm=()=>true;vm.runInContext("ramAutoMonth('online')",f.ctx);
 assert.equal(f.get('ram_online_time0').value,'');
 assert.equal(f.get('ram_online_time7').value,'19:35');
 await vm.runInContext("ramSave('online')",f.ctx);
 const body=JSON.parse(f.calls.filter(c=>c.url.endsWith('/remote/update')).at(-1).options.body);
 assert.deepEqual(Object.keys(body.patch),['ramadanPlan']);
 const result=JSON.parse(body.patch.ramadanPlan);
 assert.ok(result.rows.every(r=>r.times.slice(0,7).every(t=>t==='')));
 assert.equal(result.rows[0].times[7],'19:35');
 assert.equal(result.rows[0].photo,p[0].photo);assert.equal(result.rows[0].name,p[0].name);assert.equal(result.rows[0].eventTime,p[0].eventTime);
});
