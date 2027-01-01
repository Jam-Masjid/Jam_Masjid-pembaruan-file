import {registryAction,registryName,managedName,managedTV,normalizeCode,normalizeRemoteCode,digest} from './manager.mjs';
import {managerPage} from './manager-page.mjs';
import '../app/src/main/assets/ramadan-core.js';
const MAX_BODY = 114688; // bounded: includes seasonal plan and optimistic base
const MAX_PAIRED = 20;
const HASH = /^[a-f0-9]{64}$/;
const sha256 = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2,'0')).join('');
const TEXT_FIELDS = {
  announcement: 6000, report: 6000, message: 2000,
  jumatKhatib: 200, jumatImam: 200, jumatMuadzin: 200, jumatTema: 500,
  pengajianTanggal: 10, pengajianJam: 30, pengajianPenceramah: 200, pengajianTema: 500
};
// Version 2 adds only display settings, not LAN credentials or uploaded media.
const signageFields = new Set(["kasPeriode","kasRincianMasuk","kasRincianKeluar","donasiRekening","donasiNote","nasihatJudul","nasihatIsi","nasihatSumber"]);
const fullInfoFields = new Set(['infoLayout','kajianAgenda']);
const EXT_TEXT = {kajianAgenda:2400, mosque:200, location:300, youtube:2048, backgroundUrl:2048, kasNote:6000,
  barangTinggal:6000, barangInfo:1000, kehilanganList:6000, kehilanganInfo:1000, refreshNonce:64,
  kasPeriode:100, kasRincianMasuk:1200, kasRincianKeluar:1200, donasiRekening:1000, donasiNote:500, nasihatJudul:160, nasihatIsi:2000, nasihatSumber:200};
const EXT_ENUM = {infoLayout:['panel','fullscreen'],scheduleMode:['auto','manual'],fridayMode:['auto','always_jumuah','always_dzuhur'],timezone:[7,8,9]};
const EXT_NUM = {slideDuration:[5,86400],infoSlideDuration:[5,86400],latitude:[-90,90],longitude:[-180,180],
  hijriOffset:[-3,3],kasAwal:[-1e12,1e12],kasMasuk:[-1e12,1e12],kasKeluar:[-1e12,1e12]};
const EXT_ARRAY = ['times','iq','offsets'];
const ramadanField = key => key === 'ramadanPlan';
const extended = key => ramadanField(key)|| Object.hasOwn(EXT_TEXT,key)||Object.hasOwn(EXT_ENUM,key)||Object.hasOwn(EXT_NUM,key)||EXT_ARRAY.includes(key);
function validExtended(key,val) {
  if(ramadanField(key)) return globalThis.MasjidRamadanCore.parse(val)!==null;
  if(Object.hasOwn(EXT_TEXT,key)) {
    if(typeof val!=='string'||val.length>EXT_TEXT[key]||(key==='mosque'&&!val.trim())) return false;
    if(key==='youtube'||key==='backgroundUrl') {
      if(!val) return true;
      try {const u=new URL(val);return ['http:','https:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password;} catch (_) {return false;}
    }
    return key!=='refreshNonce'||!val||/^[a-zA-Z0-9_-]{1,64}$/.test(val);
  }
  if(Object.hasOwn(EXT_ENUM,key)) return EXT_ENUM[key].includes(val);
  if(Object.hasOwn(EXT_NUM,key)) return typeof val==='number'&&Number.isFinite(val)&&val>=EXT_NUM[key][0]&&val<=EXT_NUM[key][1]&&
    (!['slideDuration','infoSlideDuration','hijriOffset'].includes(key)||Number.isInteger(val));
  if(!Array.isArray(val)||val.length!==6) return false;
  if(key==='times') return val.every(x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x));
  return val.every((x,i)=>typeof x==='string'&&/^-?\d{1,2}$/.test(x)&&Number(x)>=(key==='iq'?0:-30)&&Number(x)<=(key==='iq'?60:30)&&(key!=='iq'||i!==1||Number(x)===0));
}
const sameValue=(a,b)=>JSON.stringify(a??'')===JSON.stringify(b??'');
const modes = ['background', 'info', 'youtube', 'auto', 'video'];
const frames = ['modern', 'panorama', 'left', 'right', 'heritage', 'digital', 'classic', 'serambi'];
const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'X-Content-Type-Options': 'nosniff'
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status,headers});
function selectConfig(value, strict=false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Data tidak valid');
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (key === 'displayMode' && modes.includes(val)) out[key] = val;
    else if (key === 'frameStyle' && frames.includes(val)) out[key] = val;
    else if (Object.hasOwn(TEXT_FIELDS,key) && typeof val === 'string' && val.length <= TEXT_FIELDS[key]) out[key] = val;
    else if (extended(key) && validExtended(key,val) && (strict || (value.configVersion===2 && (!fullInfoFields.has(key) || value.fullscreenVersion===1) && (!ramadanField(key) || value.ramadanVersion===1)))) out[key] = val;
    else if (!strict && key === 'configVersion' && val === 2) out.configVersion = 2;
    else if (!strict && key === 'videoVersion' && val === 1) out.videoVersion = 1;
    else if (!strict && key === 'signageVersion' && val === 1) out.signageVersion = 1;
    else if (!strict && key === 'ramadanVersion' && val === 1) out.ramadanVersion = 1;
    else if (!strict && key === 'fullscreenVersion' && val === 1) out.fullscreenVersion = 1;
    else if (!strict && key === 'mosque' && typeof val === 'string') out.mosque = val.slice(0,200);
    else if (strict) throw new Error('Kolom tidak diizinkan atau terlalu panjang: ' + key);
  }
  return out;
}
async function readBody(req) {
  if (!req.body) throw new Error('Data kosong');
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let size=0, data='';
  try {
    while (true) {
      const {value,done}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>MAX_BODY) throw new Error('Data terlalu besar');
      data+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(data+decoder.decode());
  } finally { await reader.cancel().catch(()=>{}); }
}
async function authorized(request, secret) {
  if(typeof secret!=='string' || secret.length<32) return false;
  const enc=new TextEncoder();
  const hash=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)));
  const a=await hash(request.headers.get('Authorization')||'');
  const b=await hash('Bearer '+secret);
  let diff=0; for(let i=0;i<a.length;i++) diff|=a[i]^b[i];
  return diff===0;
}
const registry=async(env,body)=>{
  const stub=env.MASJID.get(env.MASJID.idFromName(registryName));
  const res=await stub.fetch(new Request('https://internal/manager',{method:'POST',
    headers:{'Content-Type':'application/json','X-Relay-Role':'manager-internal'},body:JSON.stringify(body)}));
  return {status:res.status,data:await res.json()};
};
const registryResponse=result=>json(result.data,result.status);
const managerEnabled=env=>typeof env.MANAGER_TOKEN==='string'&&env.MANAGER_TOKEN.length>=32&&env.MANAGER_TOKEN!==env.TV_TOKEN&&env.MANAGER_TOKEN!==env.REMOTE_TOKEN;
function proxyManaged(request,env,route,role){
  const h=new Headers(request.headers);
  h.delete('Authorization');h.delete('X-Relay-Role');h.delete('X-Relay-Hash');h.set('X-Relay-Role',role);
  return env.MASJID.get(env.MASJID.idFromName(managedName(route.id,route.epoch))).fetch(new Request(request,{headers:h}));
}
async function managedRequest(request,env,endpoint){
  if(endpoint==='/manager'&&request.method==='GET')return new Response(managerPage,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'}});
  if(endpoint.startsWith('/manager/api/')){
    if(request.method!=='POST')return json({ok:false,error:'Metode tidak didukung'},405);
    if(!managerEnabled(env))return json({ok:false,error:'Pengelola belum diaktifkan oleh pemilik server'},503);
    if(!await authorized(request,env.MANAGER_TOKEN))return json({ok:false,error:'Kunci pengelola tidak valid'},401);
    const action=endpoint.slice('/manager/api/'.length);
    if(!['list','create','rotate','disable','remove','removeDevice'].includes(action))return json({ok:false,error:'Tidak ditemukan'},404);
    const body=await readBody(request);
    return registryResponse(await registry(env,{...body,action}));
  }
  if(endpoint==='/tv/activate'){
    if(request.method!=='POST')return json({ok:false,error:'Metode tidak didukung'},405);
    const body=await readBody(request),code=normalizeCode(body.code);
    if(!code)return json({ok:false,error:'Kode aktivasi tidak valid'},401);
    const found=await registry(env,{action:'resolveInvite',hash:await digest(code)});
    if(found.status!==200)return registryResponse(found);
    return registryResponse(await registry(env,{action:'activate',id:found.data.id,code}));
  }
  if(endpoint==='/remote/redeem'){
    if(request.method!=='POST')return json({ok:false,error:'Metode tidak didukung'},405);
    const body=await readBody(request),code=normalizeRemoteCode(body?.code);
    if(!code||!HASH.test(body?.hash||''))return json({ok:false,error:'Kode undangan tidak valid'},401);
    return registryResponse(await registry(env,{action:'redeemRemoteInvite',code,hash:body.hash}));
  }
  const tvActions={'/tv/invite':'createRemoteInvite','/tv/invite/cancel':'cancelRemoteInvite','/tv/devices':'listDevices','/tv/devices/remove':'tvRemoveDevice'};
  if(Object.hasOwn(tvActions,endpoint)){
    if(request.method!=='POST')return json({ok:false,error:'Metode tidak didukung'},405);
    const token=(request.headers.get('Authorization')||'').match(/^Bearer (mt_[a-f0-9]{24}_[a-f0-9]{64})$/)?.[1];
    if(!managedTV(token))return json({ok:false,error:'Aktivasi TV resmi diperlukan'},401);
    const body=await readBody(request);
    return registryResponse(await registry(env,{action:tvActions[endpoint],id:token.split('_')[1],token,deviceId:body?.deviceId}));
  }
  const token=(request.headers.get('Authorization')||'').match(/^Bearer ([a-zA-Z0-9_-]{32,256})$/)?.[1];
  const tvMethod={'/tv/sync':'POST','/tv/pair':'POST','/tv/revoke':'POST'}[endpoint];
  if(tvMethod&&request.method===tvMethod&&managedTV(token)){
    const id=token.split('_')[1];
    if(endpoint==='/tv/pair'){
      const body=await readBody(request);
      return registryResponse(await registry(env,{action:'pair',id,token,hash:body.hash}));
    }
    if(endpoint==='/tv/revoke')return registryResponse(await registry(env,{action:'revokeAll',id,token}));
    const route=await registry(env,{action:'tvRoute',id,token,touch:true});
    if(route.status!==200)return registryResponse(route);
    return proxyManaged(request,env,route.data,'tv');
  }
  if((endpoint==='/remote/state'&&request.method==='GET'||endpoint==='/remote/update'&&request.method==='POST')&&/^pm_[a-f0-9]{64}$/.test(token||'')){
    const route=await registry(env,{action:'remoteRoute',hash:await digest(token)});
    if(route.status!==200)return registryResponse(route);
    if(route.data.known)return proxyManaged(request,env,route.data,'master');
  }
  return null;
}
export default {
  async fetch(request, env) {
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
    const endpoint=new URL(request.url).pathname;
    if(endpoint==='/health' && request.method==='GET') return json({ok:true,service:'jam-masjid-relay',pairingVersion:1,managerVersion:1,remoteInviteVersion:1,videoVersion:1});
    try { const managed=await managedRequest(request,env,endpoint); if(managed)return managed; }
    catch(e) { return json({ok:false,error:'Layanan online sementara tidak tersedia'},503); }
    const method = {'/tv/sync':'POST','/tv/pair':'POST','/tv/revoke':'POST','/remote/state':'GET','/remote/update':'POST'}[endpoint];
    if(!method || request.method!==method) return json({ok:false,error:'Endpoint tidak ditemukan'},404);
    if(typeof env.TV_TOKEN!=='string' || env.TV_TOKEN.length<32 || typeof env.REMOTE_TOKEN!=='string' ||
      env.REMOTE_TOKEN.length<32 || env.TV_TOKEN===env.REMOTE_TOKEN) return json({ok:false,error:'Token server belum dikonfigurasi'},503);
    // Strip all caller-provided internal auth metadata. Only this Worker can reach the Durable Object.
    const forwarded=new Headers(request.headers);
    forwarded.delete('X-Relay-Role');
    forwarded.delete('X-Relay-Hash');
    forwarded.delete('Authorization');
    if(endpoint.startsWith('/tv/')) {
      if(!await authorized(request,env.TV_TOKEN)) return json({ok:false,error:'Token tidak valid'},401);
      forwarded.set('X-Relay-Role','tv');
    } else if(await authorized(request,env.REMOTE_TOKEN)) {
      forwarded.set('X-Relay-Role','master');
    } else {
      const token=(request.headers.get('Authorization')||'').match(/^Bearer (pm_[a-f0-9]{64})$/)?.[1];
      if(!token) return json({ok:false,error:'Token tidak valid'},401);
      forwarded.set('X-Relay-Role','paired');
      forwarded.set('X-Relay-Hash',await sha256(token));
    }
    try {
      const stub=env.MASJID.get(env.MASJID.idFromName('single-mosque'));
      return await stub.fetch(new Request(request,{headers:forwarded}));
    } catch(e) { return json({ok:false,error:'Relay sementara tidak tersedia'},503); }
  }
};
export class MosqueRelay {
  constructor(ctx) {
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS relay (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
  }
  load() {
    const row=this.sql.exec('SELECT data FROM relay WHERE id=1').toArray()[0];
    return row?JSON.parse(row.data):{config:null,lastSeen:0,pending:null,applied:null};
  }
  save(state) {
    this.sql.exec('INSERT INTO relay (id,data) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',JSON.stringify(state));
  }
  async fetch(request) {
    try {
      const endpoint=new URL(request.url).pathname;
      // Parse before accessing SQLite; read/modify/write below has no await.
      const body=request.method==='POST'?await readBody(request):null;
      if(endpoint==='/manager'&&request.headers.get('X-Relay-Role')==='manager-internal'){
        const result=await registryAction(this,body);
        return json(result.data,result.status);
      }
      const state=this.load();
      const role=request.headers.get('X-Relay-Role');
      const paired=Array.isArray(state.paired)?state.paired:[];
      if(endpoint.startsWith('/tv/')) {
        if(role!=='tv') return json({ok:false,error:'Token tidak valid'},401);
      } else if(role!=='master' && (role!=='paired' || !paired.includes(request.headers.get('X-Relay-Hash')))) {
        return json({ok:false,error:'Token tidak valid'},401);
      }
      if(endpoint==='/tv/pair') {
        if(!body || typeof body.hash!=='string' || !HASH.test(body.hash)) return json({ok:false,error:'Kode pairing tidak valid'},400);
        if(!paired.includes(body.hash)) {
          if(paired.length>=MAX_PAIRED) return json({ok:false,error:'Batas perangkat; cabut akses lama di TV'},409);
          state.paired=[...paired,body.hash];
          this.save(state);
        }
        return json({ok:true});
      }
      if(endpoint==='/tv/revoke') {
        state.paired=[];
        this.save(state);
        return json({ok:true});
      }
      if(endpoint==='/tv/sync') {
        const config=selectConfig(body.config);
        if(state.pending && body.ack===state.pending.id) {
          state.applied={id:state.pending.id,at:Date.now()};
          state.pending=null;
        }
        state.config=config;
        state.lastSeen=Date.now();
        this.save(state);
        return json({ok:true,pending:state.pending && ((Object.keys(state.pending.patch).some(extended) && config.configVersion!==2) || ((state.pending.patch.frameStyle==="serambi" || Object.keys(state.pending.patch).some(key=>signageFields.has(key))) && config.signageVersion!==1) || (Object.keys(state.pending.patch).some(key=>fullInfoFields.has(key)) && config.fullscreenVersion!==1) || (Object.keys(state.pending.patch).some(ramadanField) && config.ramadanVersion!==1)) ? null : state.pending});
      }
      if(endpoint==='/remote/state') return json({ok:true,config:state.config,lastSeen:state.lastSeen,
        pending:state.pending,applied:state.applied,online:Date.now()-state.lastSeen<45000});
      if(endpoint==='/remote/update') {
        if(!state.config) return json({ok:false,error:'Hubungkan TV terlebih dahulu'},409);
        if(state.pending) return json({ok:false,error:'Masih ada perubahan menunggu TV'},409);
        const patch=selectConfig(body.patch,true);
        if(Object.keys(patch).some(extended) && state.config.configVersion!==2) return json({ok:false,error:'Perbarui aplikasi TV untuk pengaturan lengkap'},409);
        if(!Object.keys(patch).length) return json({ok:false,error:'Tidak ada perubahan'},400);
        if(Object.hasOwn(patch,'frameStyle') && !frames.includes(state.config.frameStyle)) return json({ok:false,error:'Perbarui aplikasi TV untuk mengganti frame'},409);
        if((patch.frameStyle==='serambi' || Object.keys(patch).some(key=>signageFields.has(key))) && state.config.signageVersion!==1) return json({ok:false,error:'Perbarui aplikasi TV untuk frame Serambi'},409);
        if(Object.keys(patch).some(ramadanField) && state.config.ramadanVersion!==1) return json({ok:false,error:'Perbarui aplikasi TV untuk Mode Ramadan'},409);
        if(Object.keys(patch).some(key=>fullInfoFields.has(key)) && state.config.fullscreenVersion!==1) return json({ok:false,error:'Perbarui aplikasi TV untuk slide layar penuh'},409);
        if((patch.frameStyle==='classic' || patch.displayMode==='video') && state.config.videoVersion!==1) return json({ok:false,error:'Perbarui aplikasi TV untuk frame biru dan video lokal'},409);
        const base=selectConfig(body.base,true);
        if(Object.keys(patch).some(key=>!sameValue(base[key],state.config[key]))) return json({ok:false,error:'Data TV berubah. Muat ulang sebelum mengirim'},409);
        state.pending={id:crypto.randomUUID(),patch,createdAt:Date.now()};
        this.save(state);
        return json({ok:true,queued:true,id:state.pending.id},202);
      }
      return json({ok:false,error:'Tidak ditemukan'},404);
    } catch(e) { return json({ok:false,error:'Permintaan tidak valid'},400); }
  }
}
