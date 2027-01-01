import {test} from 'node:test';
import assert from 'node:assert/strict';
import './worker.mjs';
import worker,{MosqueRelay} from './worker.mjs';
import {readFileSync} from 'node:fs';
const R=globalThis.MasjidRamadanCore;
const plan=()=>Object.assign(R.fresh(),{enabled:true,start:'2027-02-08'});
const local=(y,m,d,h=12,min=0)=>new Date(y,m-1,d,h,min);
const base=['04:20','05:36','11:45','15:00','18:00','19:12'];
test('defaults inactive; explicit start, 29/30 days and year boundary end',()=>{
  assert.equal(R.dayIndex(R.parse(''),local(2027,2,8)), -1);
  const p=plan();assert.equal(R.dayIndex(p,local(2027,2,7)),-1);
  assert.equal(R.dayIndex(p,local(2027,2,8)),0);
  assert.equal(R.dayIndex(p,local(2027,3,9)),29);
  assert.equal(R.dayIndex(p,local(2027,3,10)),-1);
  p.days=29;p.rows.pop();assert.equal(R.dayIndex(p,local(2027,3,9)),-1);
  p.start='2027-12-20';assert.equal(R.dayIndex(p,local(2028,1,1)),12);
});
test('imsak follows corrected Subuh, manual override wins, countdown across midnight',()=>{
  const p=plan(),r=p.rows[0];r.times[1]='04:30';r.times[5]='18:05';
  assert.deepEqual(R.daily(p,r,base),['04:20','04:30','05:36','11:45','15:00','18:05','19:12','—']);
  r.times[0]='04:15';r.times[7]='20:00';
  assert.equal(R.daily(p,r,base)[0],'04:15');assert.equal(R.daily(p,r,base)[7],'20:00');
  assert.deepEqual(R.remaining(p,local(2027,2,8,17,55),()=>base),{label:'Menuju berbuka',seconds:600});
  assert.deepEqual(R.remaining(p,local(2027,2,8,23,50),()=>base),{label:'Menuju imsak',seconds:15600});
  assert.equal(R.remaining(p,local(2027,3,9,23,50),()=>base),null);
});
test('strict schema forbids images, arbitrary fields or invalid dates/times in relay',()=>{
  const p=plan();assert.ok(R.parse(JSON.stringify(p)));
  for(const change of [
    p=>p.start='2027-02-30',p=>p.rows[0].times[0]='24:00',p=>p.rows[1].photo='https://evil.invalid/photo',
    p=>p.rows[1].photo='data:image/png;base64,xxx',p=>p.rows[1].photo='../foo.jpg',p=>p.mode='wrong',
    p=>p.rows[1].theme='x'.repeat(121),p=>p.rows[1].arbitrary='secret',p=>p.duration=3,p=>p.days=29
  ]){const v=plan();change(v);assert.equal(R.parse(JSON.stringify(v)),null);}
});
test('local and cloud remote contain exact same validator as display',()=>{
  const core=readFileSync(new URL('../app/src/main/assets/ramadan-core.js',import.meta.url),'utf8').trim();
  const remote=readFileSync(new URL('../app/src/main/assets/remote.html',import.meta.url),'utf8');
  assert.ok(remote.includes(core));
});
function fixture(){
 let saved;
 const relay=new MosqueRelay({storage:{sql:{exec(q,d){if(q.startsWith('SELECT'))return {toArray:()=>saved?[{data:saved}]:[]};if(q.startsWith('INSERT'))saved=d;return {toArray:()=>[]};}}}});
 const tv='T'.repeat(48),remote='R'.repeat(48),env={TV_TOKEN:tv,REMOTE_TOKEN:remote,MASJID:{idFromName:x=>x,get:()=>relay}};
 const call=async(path,token,body)=>{const r=await worker.fetch(new Request('https://test.example'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);return {status:r.status,...await r.json()};};
 return {tv,remote,call};
}
test('old TV rejects Ramadan; capable TV queues and ACKs metadata only; existing settings survive',async()=>{
 const {tv,remote,call}=fixture(), p=plan();p.rows[0].photo='a'.repeat(32)+'.jpg';
 let cfg={mosque:'Masjid Uji',displayMode:'video',announcement:'Tetap',configVersion:2,videoVersion:1};
 const raw=JSON.stringify(p), update={patch:{ramadanPlan:raw},base:{ramadanPlan:''}};
 await call('/tv/sync',tv,{config:cfg});assert.equal((await call('/remote/update',remote,update)).status,409);
 cfg={...cfg,ramadanVersion:1,ramadanPlan:'',ramadanMedia:'data:image/jpeg;base64,abc'};
 await call('/tv/sync',tv,{config:cfg});let state=await call('/remote/state',remote);assert.equal(state.config.ramadanVersion,1);assert.ok(!('ramadanMedia' in state.config));
 assert.equal((await call('/remote/update',remote,{base:{ramadanPlan:''},patch:{ramadanPlan:'bad'}})).status,400);
 assert.equal((await call('/remote/update',tv,update)).status,401);
 const q=await call('/remote/update',remote,update);assert.equal(q.status,202);
 assert.equal((await call('/tv/sync',tv,{config:{...cfg,ramadanVersion:0}})).pending,null);
 assert.equal((await call('/tv/sync',tv,{config:cfg})).pending.patch.ramadanPlan,raw);
 await call('/tv/sync',tv,{config:{...cfg,ramadanPlan:raw},ack:q.id});
 state=await call('/remote/state',remote);assert.equal(state.applied.id,q.id);assert.equal(state.config.announcement,'Tetap');assert.equal(state.config.displayMode,'video');
 assert.equal((await call('/remote/update',remote,update)).status,409);
});
