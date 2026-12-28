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
  const call=async(path,token,body,extraHeaders={})=> {
    const r=await worker.fetch(new Request('https://example.workers.dev'+path,{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...extraHeaders},body:body?JSON.stringify(body):undefined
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

test('pairing only registers a device hash after authenticated TV approval; revoke works', async()=>{
  const {call,tv,remote}=fixture();
  const secret='pm_'+'ab'.repeat(32);
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))).toString('hex');
  await call('/tv/sync',tv,{config:{announcement:'Lama'}});
  assert.equal((await call('/remote/state',secret)).status,401);
  assert.equal((await call('/remote/state',secret,undefined,{'X-Relay-Role':'master','X-Relay-Hash':hash})).status,401);
  assert.equal((await call('/tv/pair',remote,{hash})).status,401);
  assert.equal((await call('/tv/pair',secret,{hash})).status,401);
  assert.equal((await call('/tv/pair',tv,{hash:'invalid'})).status,400);
  assert.equal((await call('/tv/pair',tv,{hash})).status,200);
  assert.equal((await call('/tv/pair',tv,{hash})).status,200);
  const state=await call('/remote/state',secret);
  assert.equal(state.status,200);
  assert.ok(!('paired' in state));
  assert.ok(!JSON.stringify(state).includes(hash));
  assert.equal((await call('/remote/state',hash)).status,401);
  assert.equal((await call('/tv/sync',secret,{config:{announcement:'x'}})).status,401);
  assert.equal((await call('/remote/update',secret,{base:{announcement:'Lama'},patch:{announcement:'Baru'}})).status,202);
  assert.equal((await call('/tv/revoke',secret,{})).status,401);
  assert.equal((await call('/tv/revoke',tv,{})).status,200);
  assert.equal((await call('/remote/state',secret)).status,401);
  assert.equal((await call('/remote/state',remote)).status,200);
});

test('device registration cap and distinct devices', async()=>{
  const {call,tv}=fixture();
  for(let i=0;i<20;i++) assert.equal((await call('/tv/pair',tv,{hash:i.toString(16).padStart(64,'0')})).status,200);
  assert.equal((await call('/tv/pair',tv,{hash:'a'.repeat(64)})).status,409);
  assert.equal((await call('/tv/revoke',tv,{})).status,200);
  assert.equal((await call('/tv/pair',tv,{hash:'a'.repeat(64)})).status,200);
});

test('frame selection is validated, queued and acknowledged; older TV cannot be sent unsupported updates', async()=>{
  const {call,tv,remote}=fixture();
  await call('/tv/sync',tv,{config:{announcement:'Lama'}});
  assert.equal((await call('/remote/update',remote,{base:{},patch:{frameStyle:'left'}})).status,409);
  assert.equal((await call('/remote/state',remote)).pending,null);
  await call('/tv/sync',tv,{config:{announcement:'Lama',frameStyle:'modern'}});
  for(const frameStyle of ['panorama','left','right','heritage','digital','modern']) {
    const current=(await call('/remote/state',remote)).config.frameStyle;
    const queued=await call('/remote/update',remote,{base:{frameStyle:current},patch:{frameStyle}});
    assert.equal(queued.status,202);
    const received=await call('/tv/sync',tv,{config:{announcement:'Lama',frameStyle:current}});
    assert.equal(received.pending.patch.frameStyle,frameStyle);
    await call('/tv/sync',tv,{config:{announcement:'Lama',frameStyle},ack:queued.id});
    const state=await call('/remote/state',remote);
    assert.equal(state.config.frameStyle,frameStyle);
    assert.equal(state.pending,null);
  }
  assert.equal((await call('/remote/update',remote,{base:{frameStyle:'modern'},patch:{frameStyle:'bad-frame'}})).status,400);
  assert.equal((await call('/remote/state',remote)).pending,null);
});

test('new Blue Original and video mode are protected by TV capability; media never enters relay',async()=>{
  const {call,tv,remote}=fixture();
  const old={frameStyle:'modern',displayMode:'background'};
  await call('/tv/sync',tv,{config:old});
  for(const patch of [{frameStyle:'classic'},{displayMode:'video'}])
    assert.equal((await call('/remote/update',remote,{base:old,patch})).status,409);
  const config={...old,videoVersion:1,serverVideos:[{url:'/videos/private.mp4'}]};
  await call('/tv/sync',tv,{config});
  let state=await call('/remote/state',remote);
  assert.equal(state.config.videoVersion,1);
  assert.ok(!('serverVideos' in state.config));
  assert.equal((await call('/remote/update',remote,{base:{},patch:{videoVersion:1}})).status,400);
  const patch={frameStyle:'classic',displayMode:'video'};
  const queued=await call('/remote/update',remote,{base:old,patch});
  assert.equal(queued.status,202);
  assert.deepEqual((await call('/tv/sync',tv,{config})).pending.patch,patch);
  await call('/tv/sync',tv,{config:{...config,...patch},ack:queued.id});
  state=await call('/remote/state',remote);
  assert.equal(state.config.frameStyle,'classic');
  assert.equal(state.config.displayMode,'video');
  assert.equal(state.pending,null);
});

test('extended online settings: typed allowlist, array conflict, old TV compatibility and ACK',async()=>{
  const {call,tv,remote}=fixture();
  const config={configVersion:2,mosque:'Masjid Uji',location:'Surabaya',kasAwal:1000,kasMasuk:200,kasKeluar:100,
    slideDuration:15,infoSlideDuration:12,fridayMode:'auto',scheduleMode:'auto',latitude:-7.25,longitude:112.75,timezone:7,hijriOffset:0,
    times:['04:00','05:20','11:30','14:50','17:45','19:00'],iq:['10','0','10','10','5','10'],offsets:['2','0','2','2','2','2'],
    barangTinggal:'',barangInfo:'',kehilanganList:'',kehilanganInfo:'',youtube:'',backgroundUrl:'',kasNote:'',refreshNonce:'',
    announcement:'Lama',logo:'private',pairingPin:'1234',serverVideos:['private']};
  await call('/tv/sync',tv,{config:{announcement:'Lama',mosque:'Old'}});
  assert.equal((await call('/remote/update',remote,{base:{mosque:'Old'},patch:{mosque:'Baru'}})).status,409);
  await call('/tv/sync',tv,{config});
  let state=await call('/remote/state',remote);
  assert.equal(state.config.configVersion,2);
  for(const field of ['logo','pairingPin','serverVideos']) assert.ok(!(field in state.config));
  assert.deepEqual(state.config.times,config.times);
  for(const patch of [{timezone:6},{latitude:91},{iq:['1','1','1','1','1','1']},{times:['24:00']},{youtube:'javascript:alert(1)'},{pairingPin:'0000'},{logo:'x'}])
    assert.equal((await call('/remote/update',remote,{base:{},patch})).status,400);
  assert.equal((await call('/remote/update',remote,{base:{times:config.times.map(()=> '00:00')},patch:{times:config.times}})).status,409);
  const patch={mosque:'Masjid Baru',kasMasuk:250,times:['04:10',...config.times.slice(1)],barangTinggal:'Payung',refreshNonce:'reload-1'};
  const base=Object.fromEntries(Object.keys(patch).map(k=>[k,config[k]]));
  const queued=await call('/remote/update',remote,{base,patch});assert.equal(queued.status,202);
  assert.equal((await call('/tv/sync',tv,{config:{announcement:'Lama'}})).pending,null);
  const delivered=await call('/tv/sync',tv,{config});assert.deepEqual(delivered.pending.patch,patch);
  await call('/tv/sync',tv,{config:{...config,...patch},ack:queued.id});
  state=await call('/remote/state',remote);assert.equal(state.pending,null);assert.equal(state.config.kasMasuk,250);assert.deepEqual(state.config.times,patch.times);
});

test('Serambi signage is opt-in, text updates queue and QR image never leaves TV',async()=>{
  const {call,tv,remote}=fixture();
  const old={configVersion:2,videoVersion:1,frameStyle:'classic',mosque:'Masjid Uji'};
  await call('/tv/sync',tv,{config:old});
  assert.equal((await call('/remote/update',remote,{base:{frameStyle:'classic'},patch:{frameStyle:'serambi'}})).status,409);
  assert.equal((await call('/remote/update',remote,{base:{nasihatIsi:''},patch:{nasihatIsi:'Pesan'}})).status,409);
  const config={...old,signageVersion:1,kasPeriode:'Januari',donasiRekening:'',nasihatIsi:'',donasiQr:'data:image/png;base64,AAAA'};
  await call('/tv/sync',tv,{config});
  let state=await call('/remote/state',remote);
  assert.equal(state.config.signageVersion,1);
  assert.equal(state.config.kasPeriode,'Januari');
  assert.equal(Object.hasOwn(state.config,'donasiQr'),false);
  assert.equal((await call('/remote/update',remote,{base:{donasiQr:''},patch:{donasiQr:'data:image/png;base64,AAAA'}})).status,400);
  const patch={frameStyle:'serambi',donasiRekening:'Rekening pengurus',nasihatIsi:'Pesan jamaah'};
  const queued=await call('/remote/update',remote,{base:{frameStyle:'classic',donasiRekening:'',nasihatIsi:''},patch});
  assert.equal(queued.status,202);
  assert.deepEqual((await call('/tv/sync',tv,{config})).pending.patch,patch);
  assert.equal((await call('/tv/sync',tv,{config:old})).pending,null);
  await call('/tv/sync',tv,{config:{...config,...patch},ack:queued.id});
  state=await call('/remote/state',remote);
  assert.equal(state.config.frameStyle,'serambi');
  assert.equal(state.config.nasihatIsi,'Pesan jamaah');
  assert.equal(state.pending,null);
  assert.equal((await call('/remote/update',remote,{base:{nasihatIsi:'Pesan jamaah'},patch:{nasihatIsi:'x'.repeat(2001)}})).status,400);
});

test('fullscreen controls validate, queue and ACK only on capable TV, retaining previous capabilities',async()=>{
  const {call,tv,remote}=fixture();
  const old={configVersion:2,videoVersion:1,signageVersion:1,frameStyle:'serambi',infoLayout:'panel',kajianAgenda:''};
  await call('/tv/sync',tv,{config:old});
  let state=await call('/remote/state',remote);
  assert.equal(Object.hasOwn(state.config,'infoLayout'),false);
  const patch={infoLayout:'fullscreen',kajianAgenda:'Ahad | Subuh | Ustadz Uji | Tema'};
  const base={infoLayout:'panel',kajianAgenda:''};
  assert.equal((await call('/remote/update',remote,{base,patch})).status,409);
  const config={...old,fullscreenVersion:1};
  await call('/tv/sync',tv,{config});
  state=await call('/remote/state',remote);
  assert.equal(state.config.fullscreenVersion,1);assert.equal(state.config.infoLayout,'panel');
  assert.equal((await call('/remote/update',remote,{base,patch:{infoLayout:'anything'}})).status,400);
  assert.equal((await call('/remote/update',remote,{base,patch:{kajianAgenda:'x'.repeat(2401)}})).status,400);
  const queued=await call('/remote/update',remote,{base,patch});assert.equal(queued.status,202);
  assert.equal((await call('/tv/sync',tv,{config:old})).pending,null);
  assert.deepEqual((await call('/tv/sync',tv,{config})).pending.patch,patch);
  await call('/tv/sync',tv,{config:{...config,...patch},ack:queued.id});
  state=await call('/remote/state',remote);
  assert.equal(state.config.infoLayout,'fullscreen');assert.equal(state.config.kajianAgenda,patch.kajianAgenda);
  assert.equal(state.config.signageVersion,1);assert.equal(state.pending,null);
});
