// Manager uses the existing private Durable Object binding; each managed TV gets
// its own relay instance and generation. Nothing is written to the legacy relay.
const HEX=/^[a-f0-9]{64}$/;
const ID=/^[a-f0-9]{24}$/;
const randomHex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
export const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const response=(data,status=200)=>({data,status});
const fail=(error,status=400)=>response({ok:false,error},status);
const success=fields=>response({ok:true,...fields});
const TTL=15*60*1000, CAP=100, MAX_DEVICES=20;
const REMOTE_INVITE_TTL=24*60*60*1000;
export const registryName='managed-registry-v1';
export const managedName=(id,epoch)=>'managed-relay-'+id+'-'+epoch;
export const formatCode=()=> 'JM-'+randomHex(10).toUpperCase().match(/.{4}/g).join('-');
export const normalizeCode=code=>typeof code==='string'&&/^JM-(?:[A-F0-9]{4}-){4}[A-F0-9]{4}$/i.test(code.trim())?code.trim().toUpperCase():null;
const formatRemoteCode=()=> "JR-"+randomHex(16).toUpperCase().match(/.{8}/g).join("-");
export const normalizeRemoteCode=code=>typeof code==="string"&&/^JR-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/i.test(code.trim())?code.trim().toUpperCase():null;
export const managedTV=token=>typeof token==='string'&&/^mt_[a-f0-9]{24}_[a-f0-9]{64}$/.test(token);
const route=t=>({id:t.id,epoch:t.epoch});
const listItem=t=>({id:t.id,name:t.name,active:!!t.tvHash,enabled:t.enabled,
  activationExpires:t.inviteHash?t.expires:null,online:!!t.tvHash&&t.enabled&&Date.now()-t.lastSeen<45000,
  lastSeen:t.lastSeen||null,devices:t.devices.map(d=>({id:d.id,addedAt:d.addedAt}))});
export async function registryAction(relay,body) {
  // Hashing precedes reading storage. From load to save there is no await.
  if(!body||typeof body!=='object')return fail('Data tidak valid');
  const {action,id}=body;
  let code=null,inviteHash=null,tvToken=null,tvHash=null;
  if(action==='create'||action==='rotate'){
    code=formatCode();inviteHash=await digest(code);
  } else if(action==='activate'){
    const normalized=normalizeCode(body.code);
    if(!normalized||!ID.test(body.id||'')) return fail('Kode tidak valid atau kedaluwarsa',401);
    inviteHash=await digest(normalized);
    tvToken='mt_'+body.id+'_'+randomHex(32);tvHash=await digest(tvToken);
  } else if(['tvRoute','pair','revokeAll','createRemoteInvite','cancelRemoteInvite','listDevices','tvRemoveDevice'].includes(action)){
    if(!managedTV(body.token)||body.token.split('_')[1]!==id)return fail('Token TV tidak valid',401);
    tvHash=await digest(body.token);
    if(action==='createRemoteInvite'){code=formatRemoteCode();inviteHash=await digest(code);}
  } else if(action==='redeemRemoteInvite'){
    const normalized=normalizeRemoteCode(body.code);
    if(!normalized||!HEX.test(body.hash||''))return fail('Kode undangan tidak valid',401);
    inviteHash=await digest(normalized);
  }
  const state=relay.load(), tenants=Array.isArray(state.tenants)?state.tenants:[];
  const save=()=>relay.save({tenants});
  const tenant=ID.test(id||'')?tenants.find(t=>t.id===id):null;
  if(action==='list')return success({masjids:tenants.map(listItem)});
  if(action==='create'){
    const name=typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>120)return fail('Isi nama masjid (maks. 120 karakter)');
    if(tenants.length>=CAP)return fail('Batas TV terdaftar tercapai',409);
    const t={id:randomHex(12),name,enabled:true,epoch:1,inviteHash,expires:Date.now()+TTL,tvHash:null,lastSeen:0,devices:[]};
    tenants.push(t);save();return success({masjid:listItem(t),code,expires:t.expires});
  }
  // Look up by activation hash without disclosing tenant IDs to unactivated clients.
  if(action==='resolveInvite'){
    if(!HEX.test(body.hash||''))return fail('Kode tidak valid',401);
    const t=tenants.find(t=>t.enabled&&t.inviteHash===body.hash&&t.expires>Date.now());
    return t?success({id:t.id}):fail('Kode tidak valid atau kedaluwarsa',401);
  }
  if(action==='redeemRemoteInvite'){
    const t=tenants.find(t=>t.enabled&&t.tvHash&&t.remoteInvite?.hash===inviteHash&&t.remoteInvite.expires>Date.now());
    if(!t)return fail('Kode undangan salah, sudah digunakan atau kedaluwarsa',401);
    if(tenants.some(t=>t.devices.some(d=>d.hash===body.hash)))return fail('HP sudah terdaftar',409);
    if(t.devices.length>=MAX_DEVICES)return fail('Batas 20 remot tercapai',409);
    t.devices.push({id:crypto.randomUUID(),hash:body.hash,addedAt:Date.now()});
    delete t.remoteInvite;
    save();return success({masjid:t.name});
  }
  if(action==='remoteRoute'){
    if(!HEX.test(body.hash||''))return fail('Token remot tidak valid',401);
    const t=tenants.find(t=>t.devices.some(d=>d.hash===body.hash));
    return t&&t.enabled&&t.tvHash?success({known:true,...route(t)}):success({known:false});
  }
  if(!tenant)return fail('Perangkat tidak ditemukan',404);
  if(action==='rotate'){
    // Old TV and HP credentials become invalid; a new relay generation avoids stale commands.
    delete tenant.remoteInvite;tenant.epoch++;tenant.enabled=true;tenant.tvHash=null;tenant.lastSeen=0;tenant.devices=[];
    tenant.inviteHash=inviteHash;tenant.expires=Date.now()+TTL;
    save();return success({masjid:listItem(tenant),code,expires:tenant.expires});
  }
  if(action==='disable'){
    delete tenant.remoteInvite;tenant.epoch++;tenant.enabled=false;tenant.tvHash=null;tenant.inviteHash=null;tenant.expires=0;tenant.lastSeen=0;tenant.devices=[];
    save();return success({});
  }
  if(action==='remove'){
    // Delete only the registry entry; old generation cannot be routed afterward.
    tenants.splice(tenants.indexOf(tenant),1);save();return success({});
  }
  if(action==='removeDevice'){
    const index=tenant.devices.findIndex(d=>d.id===body.deviceId);
    if(index<0)return fail('Remot tidak ditemukan',404);
    tenant.devices.splice(index,1);save();return success({});
  }
  if(action==='activate'){
    if(!tenant.enabled||tenant.inviteHash!==inviteHash||tenant.expires<=Date.now()||tenant.tvHash)return fail('Kode tidak valid atau kedaluwarsa',401);
    tenant.inviteHash=null;tenant.expires=0;tenant.tvHash=tvHash;save();
    return success({token:tvToken,masjid:tenant.name});
  }
  if(!tenant.enabled||!tvHash||tenant.tvHash!==tvHash)return fail('Token TV tidak valid atau dicabut',401);
  if(action==='tvRoute'){
    if(body.touch===true){tenant.lastSeen=Date.now();save();}
    return success(route(tenant));
  }
  if(action==='createRemoteInvite'){
    if(tenant.devices.length>=MAX_DEVICES)return fail('Batas 20 remot tercapai',409);
    tenant.remoteInvite={hash:inviteHash,expires:Date.now()+REMOTE_INVITE_TTL};
    save();return success({code,expires:tenant.remoteInvite.expires,masjid:tenant.name});
  }
  if(action==='cancelRemoteInvite'){delete tenant.remoteInvite;save();return success({});}
  if(action==='listDevices')return success({devices:listItem(tenant).devices,masjid:tenant.name});
  if(action==='tvRemoveDevice'){
    const index=tenant.devices.findIndex(d=>d.id===body.deviceId);
    if(index<0)return fail('Remot tidak ditemukan',404);
    tenant.devices.splice(index,1);save();return success({});
  }
  if(action==='pair'){
    if(!HEX.test(body.hash||''))return fail('Kode pairing tidak valid');
    if(tenant.devices.some(d=>d.hash===body.hash))return success({});
    if(tenants.some(t=>t.devices.some(d=>d.hash===body.hash)))return fail('Remot sudah terdaftar pada TV lain',409);
    if(tenant.devices.length>=MAX_DEVICES)return fail('Batas 20 remot tercapai',409);
    tenant.devices.push({id:crypto.randomUUID(),hash:body.hash,addedAt:Date.now()});save();return success({});
  }
  if(action==='revokeAll'){delete tenant.remoteInvite;tenant.devices=[];save();return success({});}
  return fail('Perintah tidak ditemukan',404);
}
