export const managerPage = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Jam Masjid Token Manager</title>
<style>
:root{color-scheme:light;--green:#155d4b;--dark:#103b32;--line:#dce7e2;--muted:#5a7068;--bg:#f3f7f4;font-family:system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:#17382f}header{background:var(--dark);padding:24px max(18px,calc((100% - 900px)/2));color:white}header h1{margin:0;font-size:23px}header p{margin:6px 0 0;color:#c4e3d5;font-size:13px}main{max-width:900px;margin:auto;padding:18px;display:grid;gap:15px}section,article{background:white;border:1px solid var(--line);border-radius:16px;padding:18px}h2{font-size:18px;margin:0 0 13px}h3{margin:0;font-size:17px;overflow-wrap:anywhere}p{line-height:1.5}label{display:block;font-weight:650;margin:9px 0 5px;font-size:13px}input{width:100%;border:1px solid #aabeb6;padding:12px;border-radius:9px;font:inherit;color:#17382f;background:white}button{border:0;background:var(--green);color:white;border-radius:9px;padding:12px 15px;font:600 14px system-ui;cursor:pointer;min-height:44px}button:disabled{opacity:.45;cursor:wait}.secondary{background:#edf4f0;color:#155d4b}.danger{background:#f9e2df;color:#991b1b}.row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.muted,small{color:var(--muted);font-size:13px}.badge{font-size:12px;padding:5px 9px;border-radius:20px;background:#edf1ef;color:#486158}.online{background:#ddf7e9;color:#14623d}.error{color:#a22626}.code{font-size:clamp(15px,4.2vw,24px);font-weight:800;letter-spacing:.035em;overflow-wrap:anywhere;color:var(--dark);background:#e9f5ed;padding:14px;border-radius:9px;user-select:all}#manager{display:grid;gap:14px}.list{display:grid;gap:10px}.device{border-top:1px solid var(--line);padding:10px 0 0;margin-top:10px}.counts{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.count{padding:13px 10px;background:#eaf2ed;border-radius:10px;text-align:center}.count strong{font-size:22px;display:block}.actions{margin-top:13px;display:flex;flex-wrap:wrap;gap:7px}.message{min-height:20px;overflow-wrap:anywhere}[hidden]{display:none!important}#login button{width:100%;margin-top:12px}#create button{margin-top:10px}.note{margin:5px 0 0}.login{max-width:520px;margin:0 auto;width:100%}dialog{border:1px solid var(--line);border-radius:12px;max-width:90vw;padding:18px}dialog::backdrop{background:#0007}
</style></head><body><header><h1>Jam Masjid Token Manager</h1><p>Aktivasi TV &amp; kelola akses remot online</p></header>
<main><section id="login" class="login"><h2>Masuk pengelola</h2><p class="muted">Masukkan kunci khusus pengelola yang dibuat sekali oleh pemilik server. Bukan token TV atau Cloudflare API.</p><label for="key">Kunci pengelola</label><input type="password" id="key" maxlength="256" autocomplete="off" placeholder="Kunci pengelola" spellcheck="false"><button id="signIn" type="button">Masuk</button></section>
<div id="message" class="message" role="status" aria-live="polite"></div>
<div id="manager" hidden><section><div class="row"><h2>Perangkat masjid</h2><button id="signOut" class="secondary">Keluar</button></div><div class="counts"><div class="count"><strong id="total">0</strong><small>Terdaftar</small></div><div class="count"><strong id="online">0</strong><small>Online</small></div><div class="count"><strong id="remotes">0</strong><small>Remot</small></div></div></section>
<section id="create"><h2>Daftarkan TV baru</h2><label for="name">Nama masjid / identitas TV</label><input id="name" maxlength="120" placeholder="Contoh: Masjid Al-Ikhlas – TV utama"><button id="generate">Buat kode aktivasi</button></section>
<section id="activation" hidden><h2>Kode aktivasi TV</h2><div id="code" class="code"></div><p class="muted" id="expires"></p><div class="row"><button id="copy">Salin kode</button><button id="hideCode" class="secondary">Tutup</button></div><p class="muted note">Masukkan kode pada pengaturan koneksi online TV. Setelah berhasil diaktivasi, TV aktif tanpa batas waktu hingga dicabut. Kode ini hanya untuk pemasangan pertama, bukan untuk HP Remote.</p></section>
<section><div class="row"><h2>Daftar TV</h2><button id="reload" class="secondary">Muat ulang</button></div><div id="list" class="list"></div></section></div></main>
<dialog id="confirm"><h2 id="confirmTitle">Konfirmasi</h2><p id="confirmText"></p><div class="row"><button id="cancel" class="secondary">Batal</button><button id="confirmYes" class="danger">Lanjutkan</button></div></dialog>
<script>
'use strict';
const el=id=>document.getElementById(id);
let secret='',busy=false,records=[],pendingAction=null,version=0;
function say(message,error=false){el('message').textContent=message;el('message').className='message'+(error?' error':'');}
function displayDate(value){return value?new Date(value).toLocaleString('id-ID'):'Belum pernah';}
function createEl(tag,content,cls){const node=document.createElement(tag);if(content!==null)node.textContent=content;if(cls)node.className=cls;return node;}
function actionButton(label,cls,callback){const b=createEl('button',label,cls);b.type='button';b.addEventListener('click',callback);return b;}
async function api(action,body={}){
 const res=await fetch('/manager/api/'+action,{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error'});
 const data=await res.json();
 if(!res.ok||!data.ok){const e=new Error(data.error||'HTTP '+res.status);e.status=res.status;throw e;}return data;
}
function logOut(){version++;secret='';records=[];el('key').value='';el('code').textContent='';el('activation').hidden=true;el('manager').hidden=true;el('login').hidden=false;el('list').replaceChildren();say('');}
function showCode(data){el('activation').hidden=false;el('code').textContent=data.code;el('expires').textContent='Batas pemasangan pertama: '+displayDate(data.expires)+' · sekali pakai';el('activation').scrollIntoView({behavior:'smooth',block:'nearest'});}
function ask(title,message,fn){pendingAction=fn;el('confirmTitle').textContent=title;el('confirmText').textContent=message;el('confirm').showModal();}
function render(){
 el('total').textContent=records.length;el('online').textContent=records.filter(t=>t.online).length;el('remotes').textContent=records.reduce((n,t)=>n+t.devices.length,0);
 const list=el('list');list.replaceChildren();
 if(!records.length){list.append(createEl('p','Belum ada TV. Daftarkan TV pertama di atas.','muted'));return;}
 records.forEach(t=>{
  const card=createEl('article',null);const head=createEl('div',null,'row');head.append(createEl('h3',t.name),createEl('span',!t.enabled?'Dinonaktifkan':t.online?'Online':t.active?'Offline':'Belum aktif',t.online?'badge online':'badge'));card.append(head);
  card.append(createEl('p','Kontak terakhir: '+displayDate(t.lastSeen),'muted'));
  if(t.active&&t.enabled)card.append(createEl('p','Aktivasi permanen · tanpa batas waktu','muted'));
  if(t.activationExpires)card.append(createEl('p','Kode sebelumnya berlaku hingga '+displayDate(t.activationExpires),'muted'));
  const controls=createEl('div',null,'actions');
  controls.append(actionButton('Kode pengganti','secondary',()=>ask('Ganti kode aktivasi?','Akses TV dan remot lama dicabut. Jadwal dan data lokal TV tidak dihapus.',()=>mutate('rotate',{id:t.id},true))),actionButton('Nonaktifkan','danger',()=>ask('Nonaktifkan TV?','TV tetap berfungsi secara lokal, tetapi koneksi Internet untuk unit ini dihentikan.',()=>mutate('disable',{id:t.id}))),actionButton('Hapus daftar','danger',()=>ask('Hapus dari daftar?','Akses TV dan seluruh remot dicabut. Data dalam aplikasi TV tidak dihapus.',()=>mutate('remove',{id:t.id}))));
  card.append(controls);card.append(createEl('p','Remot terhubung: '+t.devices.length,'muted'));
  t.devices.forEach(d=>{const row=createEl('div',null,'row device');const text=createEl('div',null);text.append(createEl('strong','Remot '+d.id.slice(0,8).toUpperCase()),createEl('div','Pairing: '+displayDate(d.addedAt),'muted'));row.append(text,actionButton('Cabut','danger',()=>ask('Cabut akses remot?','HP tersebut harus pairing ulang di TV.',()=>mutate('removeDevice',{id:t.id,deviceId:d.id}))));card.append(row);});
  list.append(card);
 });
}
async function refresh(){const thisVersion=version;const data=await api('list');if(thisVersion!==version)return;records=data.masjids;render();}
async function mutate(action,body,code=false){
 if(busy||!secret)return;busy=true;const thisVersion=version;
 try{const data=await api(action,body);if(thisVersion!==version)return;if(code)showCode(data);await refresh();if(thisVersion===version)say('Perubahan berhasil disimpan.');}
 catch(e){if(thisVersion===version)say(e.message,true);}finally{busy=false;}
}
el('signIn').onclick=async()=>{if(busy)return;const value=el('key').value.trim();if(value.length<32){say('Kunci minimal 32 karakter.',true);return;}busy=true;secret=value;el('signIn').disabled=true;
try{await refresh();el('key').value='';el('login').hidden=true;el('manager').hidden=false;say('Terhubung ke server.');}catch(e){secret='';say(e.message,true);}finally{busy=false;el('signIn').disabled=false;}};
el('signOut').onclick=logOut;el('reload').onclick=()=>{if(secret&&!busy)refresh().catch(e=>say(e.message,true));};
el('generate').onclick=()=>{const name=el('name').value.trim();if(!name){say('Isi nama masjid.',true);return;}mutate('create',{name},true);};
el('hideCode').onclick=()=>{el('activation').hidden=true;el('code').textContent='';};
el('copy').onclick=async()=>{const code=el('code').textContent;try{await navigator.clipboard.writeText(code);say('Kode disalin.');}catch(_){const selection=window.getSelection();const range=document.createRange();range.selectNodeContents(el('code'));selection.removeAllRanges();selection.addRange(range);say('Kode dipilih. Tekan lama lalu Salin.');}};
el('cancel').onclick=()=>{pendingAction=null;el('confirm').close();};el('confirmYes').onclick=()=>{const fn=pendingAction;pendingAction=null;el('confirm').close();if(fn)fn();};
setInterval(()=>{if(secret&&!busy)refresh().catch(()=>{});},15000);
</script></body></html>`;
