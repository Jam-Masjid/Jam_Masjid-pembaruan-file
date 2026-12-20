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
function fixture(saved=null,{reject=false,frameStyle}={}) {
  let stored=saved;
  const nodes=new Map(), calls=[];
  const get=id=>{
    if(!nodes.has(id)) nodes.set(id,{value:'',textContent:'',hidden:id==='onlinePanel',disabled:false,style:{},classList:{toggle(){}},setAttribute(){},addEventListener(){}});
    return nodes.get(id);
  };
  const storage=new Map(), window={RemotCloud:{
    load:()=>JSON.stringify(stored||{}),newPairing:()=>JSON.stringify({secret:SECRET,hash:HASH}),
    save:(base,secret)=>{stored={base,secret};return true;},forget:()=>{stored=null;}
  },addEventListener(){}};
  const fetchMock=async(url,options={})=>{
    calls.push({url,options});
    if(url.endsWith('/api/pair')) return new Response(JSON.stringify({paired:true,mosque:'Masjid Uji',cloudPairPending:true}));
    if(url.endsWith('/remote/state')) { const data=state(); if(frameStyle!==undefined)data.config.frameStyle=frameStyle; return new Response(JSON.stringify(reject?{ok:false,error:'Token tidak valid'}:data),{status:reject?401:200}); }
    if(url.endsWith('/remote/update')) return new Response(JSON.stringify({ok:true,id:'update-1'}),{status:202});
    throw Error('Unexpected request '+url);
  };
  const ctx=vm.createContext({window,document:{getElementById:get},location:{protocol:'http:',hostname:'remote.smartmasjid.local',search:''},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},URL,URLSearchParams,AbortController,fetch:fetchMock,
    // Timers are inert in the tests; immediate commits are flushed explicitly.
    setTimeout:()=>1,clearTimeout:()=>{},console});
  vm.runInContext(code,ctx);
  vm.runInContext('loadAllConfig = async()=>{};',ctx);
  return {get,calls,storage,ctx,stored:()=>stored,pair:()=>vm.runInContext('pairDevice()',ctx)};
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
  assert.equal(f.calls[0].url,BASE+'/remote/state');
  assert.equal(f.get('cloudToken').value,'');
});
test('revoked access clears private credential and asks for pairing again',async()=>{
  const f=fixture({base:BASE,secret:SECRET},{reject:true}); await settle();
  assert.equal(f.stored(),null);
  assert.equal(f.get('cloudTV').textContent,'Akses ditolak');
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
