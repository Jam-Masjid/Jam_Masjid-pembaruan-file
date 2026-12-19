import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker, {MosqueRelay} from './worker.mjs';

function fixture() {
  let saved;
  const sql={exec(query, data) {
    if(query.startsWith('SELECT')) return {toArray:()=>saved?[{data:saved}]:[]};
    if(query.startsWith('INSERT')) saved=data;
    return {toArray:()=>[]};
  }};
  const relay=new MosqueRelay({storage:{sql}});
  const tv='T'.repeat(48), remote='R'.repeat(48);
  const env={TV_TOKEN:tv,REMOTE_TOKEN:remote,MASJID:{idFromName:x=>x,get:()=>relay}};
  const call=async(path,token,body)=> {
    const r=await worker.fetch(new Request('https://example.workers.dev'+path,{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined
    }),env);
    return {status:r.status,...await r.json()};
  };
  return {call,tv,remote};
}
test('separate credentials; queue -> TV -> acknowledgement; no PIN/photo leakage',async()=>{
  const {call,tv,remote}=fixture();
  const config={mosque:'Masjid Uji',announcement:'Lama',displayMode:'background',pairingPin:'1234',logo:'base64'};
  assert.equal((await call('/remote/state',tv)).status,401);
  assert.equal((await call('/tv/sync',remote,{config})).status,401);
  assert.equal((await call('/remote/update',remote,{base:{},patch:{announcement:'Baru'}})).status,409);
  await call('/tv/sync',tv,{config});
  let state=await call('/remote/state',remote);
  assert.equal(state.config.mosque,'Masjid Uji');
  assert.ok(!('pairingPin' in state.config) && !('logo' in state.config));
  assert.equal((await call('/remote/update',remote,{base:{announcement:'bukan lama'},patch:{announcement:'Baru'}})).status,409);
  assert.equal((await call('/remote/update',remote,{base:{},patch:{pairingPin:'0000'}})).status,400);
  const queued=await call('/remote/update',remote,{base:{announcement:'Lama'},patch:{announcement:'Baru'}});
  assert.equal(queued.status,202);
  assert.equal((await call('/remote/update',remote,{base:{},patch:{message:'kedua'}})).status,409);
  const delivery=await call('/tv/sync',tv,{config});
  assert.equal(delivery.pending.id,queued.id);
  assert.equal(delivery.pending.patch.announcement,'Baru');
  assert.equal((await call('/remote/state',remote)).pending.id,queued.id);
  config.announcement='Baru';
  await call('/tv/sync',tv,{config,ack:queued.id});
  state=await call('/remote/state',remote);
  assert.equal(state.pending,null); assert.equal(state.applied.id,queued.id);
  assert.equal(state.config.announcement,'Baru');
});
test('wrong secret or invalid cloud field never writes',async()=>{
  const {call,tv,remote}=fixture();
  await call('/tv/sync',tv,{config:{announcement:'Lama'}});
  assert.equal((await call('/remote/state','bad')).status,401);
  assert.equal((await call('/remote/update',remote,{base:{},patch:{message:'x'.repeat(2001)}})).status,400);
  assert.equal((await call('/remote/state',remote)).pending,null);
});
