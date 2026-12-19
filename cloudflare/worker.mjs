const MAX_BODY = 65536;
const TEXT_FIELDS = {
  announcement: 6000, report: 6000, message: 2000,
  jumatKhatib: 200, jumatImam: 200, jumatMuadzin: 200, jumatTema: 500,
  pengajianTanggal: 10, pengajianJam: 30, pengajianPenceramah: 200, pengajianTema: 500
};
const modes = ['background', 'info', 'youtube', 'auto'];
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
    else if (Object.hasOwn(TEXT_FIELDS,key) && typeof val === 'string' && val.length <= TEXT_FIELDS[key]) out[key] = val;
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
export default {
  async fetch(request, env) {
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
    const endpoint=new URL(request.url).pathname;
    if(endpoint==='/health' && request.method==='GET') return json({ok:true,service:'jam-masjid-relay'});
    const method = {'/tv/sync':'POST','/remote/state':'GET','/remote/update':'POST'}[endpoint];
    if(!method || request.method!==method) return json({ok:false,error:'Endpoint tidak ditemukan'},404);
    if(!env.TV_TOKEN || !env.REMOTE_TOKEN || env.TV_TOKEN===env.REMOTE_TOKEN) return json({ok:false,error:'Token server belum dikonfigurasi'},503);
    if(!await authorized(request, endpoint==='/tv/sync'?env.TV_TOKEN:env.REMOTE_TOKEN)) return json({ok:false,error:'Token tidak valid'},401);
    try {
      const stub=env.MASJID.get(env.MASJID.idFromName('single-mosque'));
      return await stub.fetch(request);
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
      const state=this.load();
      if(endpoint==='/tv/sync') {
        const config=selectConfig(body.config);
        if(state.pending && body.ack===state.pending.id) {
          state.applied={id:state.pending.id,at:Date.now()};
          state.pending=null;
        }
        state.config=config;
        state.lastSeen=Date.now();
        this.save(state);
        return json({ok:true,pending:state.pending});
      }
      if(endpoint==='/remote/state') return json({ok:true,...state,online: Date.now()-state.lastSeen<45000});
      if(endpoint==='/remote/update') {
        if(!state.config) return json({ok:false,error:'Hubungkan TV terlebih dahulu'},409);
        if(state.pending) return json({ok:false,error:'Masih ada perubahan menunggu TV'},409);
        const patch=selectConfig(body.patch,true);
        if(!Object.keys(patch).length) return json({ok:false,error:'Tidak ada perubahan'},400);
        const base=selectConfig(body.base,true);
        if(Object.keys(patch).some(key=>(base[key]??'')!==(state.config[key]??''))) return json({ok:false,error:'Data TV berubah. Muat ulang sebelum mengirim'},409);
        state.pending={id:crypto.randomUUID(),patch,createdAt:Date.now()};
        this.save(state);
        return json({ok:true,queued:true,id:state.pending.id},202);
      }
      return json({ok:false,error:'Tidak ditemukan'},404);
    } catch(e) { return json({ok:false,error:'Permintaan tidak valid'},400); }
  }
}
