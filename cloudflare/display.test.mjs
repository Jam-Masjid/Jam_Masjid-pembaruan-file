import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const asset=name=>readFileSync(new URL('../app/src/main/assets/'+name,import.meta.url),'utf8');
const html=asset('index.html'), code=asset('app.js');
const KEY='jammasjid.digital.v2.settings';
const slides=[
 'LAPORAN KEUANGAN / KAS MASJID','PETUGAS SALAT JUMAT PEKAN INI','JADWAL PENGAJIAN',
 'BARANG KETINGGALAN','BARANG KEHILANGAN','PENGUMUMAN MASJID','LAPORAN & AGENDA KEGIATAN'
];
const ALL_FRAMES=['classic','modern','panorama','left','right','heritage','digital'];
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(overrides={},player={show(){return false;},hide(){},syncPause(){}}) {
 let cfg={
  displayMode:'auto',frameStyle:'classic',slideDuration:15,infoSlideDuration:5,
  scheduleMode:'manual',times:['01:00','02:00','03:00','04:00','05:00','06:00'],iq:['0','0','0','0','0','0'],
  offsets:['0','0','0','0','0','0'],
  announcement:'Pengumuman uji',report:'Agenda uji',pengajianPenceramah:'Ustadz Uji',
  pengajianTema:'Kajian ilmu',barangTinggal:'Kunci',kehilanganList:'Dompet',youtube:'',
  photoIds:[],serverPhotos:[],serverVideos:[],updatedAt:1,...overrides
 };
 const nodes=new Map(),storage=new Map([[KEY,JSON.stringify(cfg)]]),timers=new Map();
 let now=0,timerId=0;
 function node(id,hidden=false) {
   const classes=new Set(),attrs=new Map();
   return {id,hidden,style:{},dataset:{},textContent:'',innerHTML:'',scrollTop:0,
     value:'',classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),toggle(c,b){b?classes.add(c):classes.delete(c);},contains:c=>classes.has(c)},
     addEventListener(){},getAttribute:n=>attrs.get(n)??null,hasAttribute:n=>attrs.has(n),removeAttribute:n=>attrs.delete(n),
     get src(){return attrs.get('src');},set src(v){attrs.set('src',v);}};
 }
 for(const m of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)){
   nodes.set(m[1],node(m[1],/\shidden(?:[\s>])/i.test(m[0])));
 }
 const get=id=>nodes.get(id)||null;
 get('background').classList.add('visible');
 const document={hidden:false,getElementById:get,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}};
 const window={};
 if(player)window.MasjidVideo=player;
 const addTimer=(fn,ms,repeat)=>{let id=++timerId;timers.set(id,{fn,due:now+Number(ms),ms:Number(ms),repeat});return id;};
 const clear=id=>timers.delete(id);
 const fetch=async()=>{const snapshot=structuredClone(cfg);return {ok:true,json:async()=>snapshot};};
 const ctx={document,window,location:{pathname:'/',search:'',origin:'http://127.0.0.1:8081'},navigator:{},
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
  URL,URLSearchParams,fetch,console:{warn(){},error(){},log(){}},
  setTimeout:(fn,ms)=>addTimer(fn,ms,false),clearTimeout:clear,setInterval:(fn,ms)=>addTimer(fn,ms,true),clearInterval:clear,
  Image:class{set src(v){this.onload?.();}}
 };
 vm.runInNewContext(code,ctx);
 async function advance(ms){
    const end=now+ms;
    while(true){
      const next=[...timers.entries()].filter(([,t])=>t.due<=end).sort((a,b)=>a[1].due-b[1].due||a[0]-b[0])[0];
      if(!next)break;
      const [id,t]=next;now=t.due;if(t.repeat)t.due+=t.ms;else timers.delete(id);t.fn();await settle();
    }
    now=end;
 }
 async function update(patch={},force=true){
   cfg={...cfg,...patch,updatedAt:cfg.updatedAt+1};
   await window.syncFromServer(force);await settle();
 }
 return {get,advance,update,stage:()=>['clockStage','infoStage','youtubeStage','videoStage'].filter(id=>!get(id).hidden),
   slide:()=>get('slideBadge').textContent,content:()=>get('slideContent').innerHTML};
}

test('automatic mode without photos shows information immediately and every enabled slide on all seven frames',async()=>{
 for(const frameStyle of ALL_FRAMES){
   const f=fixture({frameStyle});await settle();
   assert.equal(f.get('screen').dataset.frame,frameStyle);
   assert.deepEqual(f.stage(),['infoStage']);
   for(const expected of slides){
     assert.equal(f.slide(),expected,frameStyle);
     assert.ok(f.content().length>0);
     assert.equal(f.get('screen').dataset.stage,'media');
     await f.advance(5000);
   }
   assert.equal(f.slide(),slides[0]);
 }
});

test('automatic cycle with photos and YouTube finishes all seven info slides; frequent config sync does not restart phase',async()=>{
 const f=fixture({serverPhotos:[{url:'/photos/example.jpg'}],youtube:'https://youtu.be/dQw4w9WgXcQ'});await settle();
 assert.deepEqual(f.stage(),['clockStage']);
 for(let i=0;i<3;i++){await f.advance(4000);await f.update({message:'Teks berubah '+i});}
 await f.advance(3000);
 assert.deepEqual(f.stage(),['infoStage']);
 for(const expected of slides){
   assert.equal(f.slide(),expected);
   await f.advance(2000);await f.update({mosque:'Masjid Uji'});
   await f.advance(3000);
 }
 assert.deepEqual(f.stage(),['youtubeStage']);
 assert.match(f.get('youtube').src,/\/embed\//);
 await f.advance(15000);
 assert.deepEqual(f.stage(),['clockStage']);
 assert.equal(f.get('youtube').hasAttribute('src'),false);
});

test('switching modes and frames does not hide information; missing video player cannot break legacy modes',async()=>{
 const f=fixture({displayMode:'background'},null);await settle();
 assert.deepEqual(f.stage(),['clockStage']);
 await f.update({displayMode:'info'});assert.deepEqual(f.stage(),['infoStage']);
 await f.advance(5000);assert.equal(f.slide(),slides[1]);
 await f.update({frameStyle:'left'});assert.equal(f.slide(),slides[1]);
 await f.update({displayMode:'youtube',youtube:'https://youtu.be/abcdefghijk'});assert.deepEqual(f.stage(),['youtubeStage']);
 await f.update({displayMode:'video'});assert.deepEqual(f.stage(),['clockStage']);
 await f.update({displayMode:'auto',youtube:''});assert.deepEqual(f.stage(),['infoStage']);
 await f.update({displayMode:'background'});assert.deepEqual(f.stage(),['clockStage']);
});

test('explicit local video mode remains available; return to automatic restores information',async()=>{
 const ids=[{id:'a'.repeat(32)+'__x.mp4',url:'/videos/'+'a'.repeat(32)+'__x.mp4'}];
 const calls=[], f=fixture({displayMode:'video',serverVideos:ids},{
   show(items){calls.push('show');return Array.isArray(items)&&items.length>0;}, hide(){calls.push('hide');},syncPause(){}
 });await settle();
 assert.deepEqual(f.stage(),['videoStage']);assert.ok(calls.includes('show'));
 await f.update({displayMode:'auto'});assert.deepEqual(f.stage(),['infoStage']);assert.ok(calls.includes('hide'));
});

test('a forced TV update during a previous poll reads the latest settings instead of dropping the change',async()=>{
 const f=fixture({displayMode:'info'});await settle();
 await Promise.all([f.update({displayMode:'background'}),f.update({displayMode:'auto',announcement:'Data baru'})]);
 assert.deepEqual(f.stage(),['infoStage']);
 for(let i=0;i<5;i++)await f.advance(5000);
 assert.equal(f.slide(),slides[5]);
 assert.match(f.content(),/Data baru/);
});

test('Serambi auto cycle includes donation and advice then all legacy slides',async()=>{
  const f=fixture({frameStyle:'serambi',donasiRekening:'Rekening uji',nasihatIsi:'Pesan uji'});
  await settle();
  assert.equal(f.get('screen').dataset.frame,'serambi');
  assert.deepEqual(f.stage(),['infoStage']);
  const expected=['LAPORAN KEUANGAN MASJID','DONASI MASJID','PESAN UNTUK JAMAAH',...slides.slice(1)];
  for(const label of expected){assert.equal(f.slide(),label);assert(f.content().length>0);await f.advance(5000);}
  assert.equal(f.slide(),expected[0]);
  await f.update({frameStyle:'classic',donasiRekening:'',nasihatIsi:''});
  assert.equal(f.slide(),slides[0]);
});

test('opt-in fullscreen automatic cycle shows clock even without photos, every information slide, and returns to the chosen frame',async()=>{
  const f=fixture({frameStyle:'classic',infoLayout:'fullscreen',kajianAgenda:'Ahad | Pagi | Ustadz Uji | Fikih\nRabu | Malam | <script>Uji</script> | Akhlak',donasiRekening:'Rekening resmi',nasihatIsi:'Nasihat uji'});
  await settle();
  assert.deepEqual(f.stage(),['clockStage']);
  assert.equal(f.get('screen').dataset.infoFullscreen,'false');
  await f.advance(15000);
  const expected=[slides[0],'DONASI MASJID','PESAN UNTUK JAMAAH',slides[1],slides[2],'JADWAL KAJIAN MASJID',...slides.slice(3)];
  for(const label of expected){
    assert.equal(f.slide(),label);
    assert.equal(f.get('screen').dataset.infoFullscreen,'true');
    assert.equal(f.get('fullInfoHeader').hidden,false);
    assert.equal(f.get('fullInfoFooter').hidden,false);
    if(label==='JADWAL KAJIAN MASJID'){
      assert.match(f.content(),/Ahad/);assert.match(f.content(),/&lt;script&gt;Uji&lt;\/script&gt;/);
    }
    await f.advance(5000);
  }
  assert.deepEqual(f.stage(),['clockStage']);
  assert.equal(f.get('screen').dataset.frame,'classic');
  assert.equal(f.get('screen').dataset.infoFullscreen,'false');
  assert.equal(f.get('fullInfoFooter').hidden,true);
  await f.update({displayMode:'info'});
  assert.equal(f.get('screen').dataset.infoFullscreen,'true');
  await f.advance(5000);
  const slide=f.slide();
  await f.update({infoLayout:'panel'});
  assert.equal(f.slide(),slide);
  assert.equal(f.get('screen').dataset.infoFullscreen,'false');
  await f.update({infoLayout:'fullscreen',displayMode:'youtube',youtube:'https://youtu.be/abcdefghijk'});
  assert.deepEqual(f.stage(),['youtubeStage']);
  assert.equal(f.get('screen').dataset.infoFullscreen,'false');
});

test('multiple kajian pages filter past explicit dates and preserve ongoing weekly rows',async()=>{
  const f=fixture({displayMode:'info',kajianAgenda:'2000-01-01 | 07:00 | Lama | Kedaluwarsa\n'+
    ['Ahad','Senin','Selasa','Rabu','Kamis'].map(day=>day+' | 07.00 | Ustadz Uji | Tema '+day).join('\n')});
  await settle();
  await f.advance(15000);
  assert.equal(f.slide(),'JADWAL KAJIAN MASJID');assert.match(f.content(),/Jadwal 1 \/ 2/);
  assert.match(f.content(),/Rabu/);assert.doesNotMatch(f.content(),/Kedaluwarsa|Kamis/);
  await f.advance(5000);
  assert.equal(f.slide(),'JADWAL KAJIAN MASJID');assert.match(f.content(),/Kamis/);assert.match(f.content(),/Jadwal 2 \/ 2/);
});
