import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{MosqueRelay} from './worker.mjs';
import {digest,registryName} from './manager.mjs';
const TV='T'.repeat(48),REMOTE='R'.repeat(48),ADMIN='A'.repeat(48);
const config=(mosque,announcement='awal')=>({mosque,announcement,frameStyle:'modern',pairingPin:'1234',privatePhoto:'secret'});
function fixture(admin=ADMIN){
 const stores=new Map(),objects=new Map();
 const env={TV_TOKEN:TV,REMOTE_TOKEN:REMOTE,MANAGER_TOKEN:admin,MASJID:{
   idFromName:n=>n,get:n=>{
    if(!objects.has(n)){
      const sql={exec(q,data){
        if(q.startsWith('SELECT'))return {toArray:()=>stores.has(n)?[{data:stores.get(n)}]:[]};
        if(q.startsWith('INSERT'))stores.set(n,data);
        return {toArray:()=>[]};
      }};
      objects.set(n,new MosqueRelay({storage:{sql}}));
    }
    return objects.get(n);
   }
 }};
 const call=async(path,token,body,extra={})=>{
  const res=await worker.fetch(new Request('https://example.workers.dev'+path,{
     method:body===undefined?'GET':'POST',headers:{Authorization:token?'Bearer '+token:'','Content-Type':'application/json',...extra},body:body===undefined?undefined:JSON.stringify(body)
  }),env);
  return {status:res.status,...await res.json()};
 };
 const adminCall=(action,body={})=>call('/manager/api/'+action,admin,body);
 const create=async(name)=>{const item=await adminCall('create',{name});assert.equal(item.status,200);return item;};
 const activate=async(code)=>{const active=await call('/tv/activate',null,{code});assert.equal(active.status,200);return active.token;};
 const pair=async(tv,remote)=>call('/tv/pair',tv,{hash:await digest(remote)});
 return {call,adminCall,create,activate,pair,stores,env};
}
test('authentication: dedicated manager credential required; old access remains available without manager secret',async()=>{
 const f=fixture(undefined);
 for(const key of [null,TV,REMOTE,'wrong'.repeat(8)])assert.equal((await f.call('/manager/api/create',key,{name:'Unauthorized'})).status,401);
 const spoof=await f.call('/manager',null,{action:'list'},{'X-Relay-Role':'manager-internal'});
 assert.equal(spoof.status,404);
 const absent=fixture('');assert.equal((await absent.adminCall('list')).status,503);
 const unsafe=fixture(TV);assert.equal((await unsafe.adminCall('list')).status,503);
 assert.equal((await absent.call('/tv/sync',TV,{config:config('legacy')})).status,200);
 assert.equal((await absent.call('/remote/state',REMOTE)).config.mosque,'legacy');
});
test('one-time setup code does not reveal credentials; expiry, concurrent use, and wrong code',async()=>{
 const f=fixture(),entry=await f.create('Masjid A');
 assert.match(entry.code,/^JM-(?:[A-F0-9]{4}-){4}[A-F0-9]{4}$/);
 const list=await f.adminCall('list');assert.equal(list.masjids.length,1);
 assert.ok(!JSON.stringify(list).includes(entry.code));
 const persisted=f.stores.get(registryName);assert.ok(!persisted.includes(entry.code));
 const wrong=await f.call('/tv/activate',null,{code:'JM-0000-0000-0000-0000-0000'});assert.equal(wrong.status,401);
 const results=await Promise.all([f.call('/tv/activate',null,{code:entry.code}),f.call('/tv/activate',null,{code:entry.code})]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,401]);
 const token=results.find(x=>x.status===200).token;assert.match(token,/^mt_[a-f0-9]{24}_[a-f0-9]{64}$/);
 assert.ok(!f.stores.get(registryName).includes(token));
 const exp=await f.create('Masjid B');
 const state=JSON.parse(f.stores.get(registryName));state.tenants.find(x=>x.id===exp.masjid.id).expires=Date.now()-1000;
 f.stores.set(registryName,JSON.stringify(state));
 assert.equal((await f.call('/tv/activate',null,{code:exp.code})).status,401);
});
test('isolates managed masjids and legacy, pairing authorizes only selected TV; frame queue/ACK continues',async()=>{
 const f=fixture(),a=await f.create('A'),b=await f.create('B');
 const at=await f.activate(a.code),bt=await f.activate(b.code),ar='pm_'+'a'.repeat(64),br='pm_'+'b'.repeat(64);
 await f.call('/tv/sync',TV,{config:config('Legacy')});
 await f.call('/tv/sync',at,{config:config('Managed A')});
 await f.call('/tv/sync',bt,{config:config('Managed B')});
 assert.equal((await f.call('/remote/state',ar)).status,401);
 assert.equal((await f.pair(at,ar)).status,200);
 assert.equal((await f.pair(bt,br)).status,200);
 assert.equal((await f.pair(bt,ar)).status,409);
 const aState=await f.call('/remote/state',ar), bState=await f.call('/remote/state',br);
 assert.equal(aState.config.mosque,'Managed A');assert.equal(bState.config.mosque,'Managed B');
 assert.ok(!('pairingPin' in aState.config));assert.ok(!('privatePhoto' in aState.config));
 assert.equal((await f.call('/remote/state',REMOTE)).config.mosque,'Legacy');
 assert.equal((await f.call('/remote/state',at)).status,401);
 assert.equal((await f.call('/tv/sync',ar,{config:config('fake')})).status,401);
 const queued=await f.call('/remote/update',ar,{base:{frameStyle:'modern'},patch:{frameStyle:'heritage'}});
 assert.equal(queued.status,202);
 assert.equal((await f.call('/tv/sync',bt,{config:config('Managed B')})).pending,null);
 assert.equal((await f.call('/tv/sync',at,{config:config('Managed A')})).pending.patch.frameStyle,'heritage');
 await f.call('/tv/sync',at,{config:{...config('Managed A'),frameStyle:'heritage'},ack:queued.id});
 assert.equal((await f.call('/remote/state',ar)).config.frameStyle,'heritage');
 assert.equal((await f.call('/remote/state',br)).config.frameStyle,'modern');
 const list=await f.adminCall('list');assert.equal(list.masjids.filter(t=>t.online).length,2);
 assert.ok(!JSON.stringify(list).includes(await digest(ar)));
 const aid=list.masjids.find(t=>t.id===a.masjid.id).devices[0].id;
 assert.equal((await f.adminCall('removeDevice',{id:a.masjid.id,deviceId:aid})).status,200);
 assert.equal((await f.call('/remote/state',ar)).status,401);
 assert.equal((await f.call('/remote/state',br)).status,200);
});
test('rotate invalidates prior activation, TV and phone access; disable/remove do not disturb other masjid or legacy',async()=>{
 const f=fixture(),a=await f.create('A'),b=await f.create('B');
 const at=await f.activate(a.code),bt=await f.activate(b.code),ar='pm_'+'c'.repeat(64);
 await f.call('/tv/sync',TV,{config:config('Legacy')});
 await f.call('/tv/sync',at,{config:config('A')});
 await f.pair(at,ar);
 await f.call('/remote/update',ar,{base:{frameStyle:'modern'},patch:{frameStyle:'left'}});
 const reissue=await f.adminCall('rotate',{id:a.masjid.id});
 assert.equal((await f.call('/tv/sync',at,{config:config('A')})).status,401);
 assert.equal((await f.call('/remote/state',ar)).status,401);
 const newTV=await f.activate(reissue.code);
 assert.equal((await f.call('/tv/sync',newTV,{config:config('A')})).pending,null);
 assert.equal((await f.pair(newTV,ar)).status,200);
 assert.equal((await f.call('/tv/revoke',newTV,{})).status,200);
 assert.equal((await f.call('/remote/state',ar)).status,401);
 assert.equal((await f.adminCall('disable',{id:a.masjid.id})).status,200);
 assert.equal((await f.call('/tv/sync',newTV,{config:config('A')})).status,401);
 assert.equal((await f.adminCall('remove',{id:a.masjid.id})).status,200);
 assert.equal((await f.call('/tv/sync',bt,{config:config('B')})).status,200);
 assert.equal((await f.call('/remote/state',REMOTE)).config.mosque,'Legacy');
});
test('manager HTML is served without credentials or client-side hardcoded keys',async()=>{
 const f=fixture();
 const res=await worker.fetch(new Request('https://example.workers.dev/manager'),f.env);
 assert.equal(res.status,200);assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 const html=await res.text();assert.match(html,/Jam Masjid Token Manager/);assert.ok(!html.includes(ADMIN));
 assert.ok(!html.includes(TV));assert.ok(!html.includes(REMOTE));
});

test('TV invitation works remotely, once only, without expiring TV or existing phones',async()=>{
 const f=fixture(),a=await f.create('A'),b=await f.create('B');
 const at=await f.activate(a.code),bt=await f.activate(b.code);
 const old='pm_'+'1'.repeat(64),newPhone='pm_'+'2'.repeat(64),other='pm_'+'3'.repeat(64);
 await f.call('/tv/sync',at,{config:config('A')});
 await f.call('/tv/sync',bt,{config:config('B')});
 await f.pair(at,old);
 for(const key of [null,TV,REMOTE,ADMIN,old])assert.equal((await f.call('/tv/invite',key,{})).status,401);
 assert.equal((await f.call('/remote/redeem',null,{code:a.code,hash:await digest(newPhone)})).status,401);
 const invitation=await f.call('/tv/invite',at,{});
 assert.match(invitation.code,/^JR-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/);
 assert.ok(invitation.expires>Date.now());
 assert.ok(!f.stores.get(registryName).includes(invitation.code));
 assert.equal((await f.call('/tv/activate',null,{code:invitation.code})).status,401);
 const results=await Promise.all([newPhone,other].map(async token=>f.call('/remote/redeem',null,{code:invitation.code,hash:await digest(token)})));
 assert.deepEqual(results.map(x=>x.status).sort(),[200,401]);
 const winner=results[0].status===200?newPhone:other,loser=winner===newPhone?other:newPhone;
 assert.equal((await f.call('/remote/state',winner)).config.mosque,'A');
 assert.equal((await f.call('/remote/state',loser)).status,401);
 assert.equal((await f.call('/remote/state',old)).config.mosque,'A');
 const devices=await f.call('/tv/devices',at,{});
 assert.equal(devices.devices.length,2);assert.ok(!JSON.stringify(devices).includes(await digest(winner)));
 assert.equal((await f.call('/tv/devices/remove',bt,{deviceId:devices.devices[1].id})).status,404);
 assert.equal((await f.call('/tv/devices/remove',at,{deviceId:devices.devices[1].id})).status,200);
 assert.equal((await f.call('/remote/state',winner)).status,401);
 assert.equal((await f.call('/remote/state',old)).status,200);
 assert.equal((await f.call('/tv/sync',at,{config:config('A')})).status,200);
});

test('replacement, expiry, cancellation, rotate and revoke invalidate invitations only as intended',async()=>{
 const f=fixture(),a=await f.create('A'),at=await f.activate(a.code);
 const old='pm_'+'4'.repeat(64),candidate='pm_'+'5'.repeat(64),hash=await digest(candidate);
 await f.pair(at,old);
 const issue=()=>f.call('/tv/invite',at,{}),redeem=code=>f.call('/remote/redeem',null,{code,hash});
 const first=await issue(),second=await issue();
 assert.equal((await redeem(first.code)).status,401);
 assert.equal((await f.call('/tv/invite/cancel',at,{})).status,200);
 assert.equal((await redeem(second.code)).status,401);
 assert.equal((await f.call('/remote/state',old)).status,200);
 const expired=await issue(),state=JSON.parse(f.stores.get(registryName));
 state.tenants[0].remoteInvite.expires=Date.now()-1000;f.stores.set(registryName,JSON.stringify(state));
 assert.equal((await redeem(expired.code)).status,401);
 const beforeRevoke=await issue();
 await f.call('/tv/revoke',at,{});
 assert.equal((await redeem(beforeRevoke.code)).status,401);
 assert.equal((await f.call('/remote/state',old)).status,401);
 const beforeRotate=await issue();await f.adminCall('rotate',{id:a.masjid.id});
 assert.equal((await redeem(beforeRotate.code)).status,401);
 assert.equal((await issue()).status,401);
});

test('invitations honor the 20-phone limit, including an invite issued before the last LAN pairing',async()=>{
 const f=fixture(),a=await f.create('A'),at=await f.activate(a.code);
 for(let i=0;i<19;i++)assert.equal((await f.pair(at,'pm_'+i.toString(16).padStart(64,'0'))).status,200);
 const invite=await f.call('/tv/invite',at,{});assert.equal(invite.status,200);
 await f.pair(at,'pm_'+'f'.repeat(64));
 assert.equal((await f.call('/remote/redeem',null,{code:invite.code,hash:await digest('pm_'+'e'.repeat(64))})).status,409);
 assert.equal((await f.call('/tv/invite',at,{})).status,409);
 assert.equal((await f.call('/tv/devices',at,{})).devices.length,20);
});
