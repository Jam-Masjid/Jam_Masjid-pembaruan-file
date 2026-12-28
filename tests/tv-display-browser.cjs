// Full WebView-page regression: real Chromium, mocked TV-local API, no internet media dependency.
const {chromium}=require('playwright');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../app/src/main/assets');
const output=path.resolve('display-test-screenshots');
const frames=['classic','modern','panorama','left','right','heritage','digital'];
const slides=['LAPORAN KEUANGAN / KAS MASJID','PETUGAS SALAT JUMAT PEKAN INI','JADWAL PENGAJIAN','BARANG KETINGGALAN','BARANG KEHILANGAN','PENGUMUMAN MASJID','LAPORAN & AGENDA KEGIATAN'];
const initial={
  mosque:'Masjid Uji Tampilan',location:'Surabaya, Jawa Timur',
  frameStyle:'classic',displayMode:'auto',scheduleMode:'manual',times:['01:00','02:00','03:00','04:00','05:00','06:00'],
  iq:['0','0','0','0','0','0'],offsets:['0','0','0','0','0','0'],
  infoSlideDuration:5,slideDuration:15,serverPhotos:[],photoIds:[],serverVideos:[],youtube:'',
  announcement:'Pengumuman: Kajian rutin Ahad pagi.',report:'Agenda: Santunan anak yatim.',
  pengajianPenceramah:'Ustadz Ahmad',pengajianTema:'Kajian ilmu dan akhlak',barangTinggal:'Kunci mobil',kehilanganList:'Dompet hitam',updatedAt:1
};
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const launch={headless:true,args:['--no-sandbox']};
 if(fs.existsSync('/usr/bin/google-chrome'))launch.executablePath='/usr/bin/google-chrome';
 const browser=await chromium.launch(launch);
 try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.clock.install({time:new Date('2026-12-20T12:00:00Z')});
 await page.clock.pauseAt(new Date('2026-12-20T12:00:01Z'));
 let cfg={...initial};
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://127.0.0.1:8081/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/api/config')return route.fulfill({json:cfg});
   if(url.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true}});
   const file=path.join(assets,url.pathname==='/'?'index.html':url.pathname.slice(1));
   return fs.existsSync(file)&&fs.statSync(file).isFile()?route.fulfill({path:file}):route.fulfill({status:404,body:''});
 });
 await page.route('https://www.youtube.com/**',r=>r.fulfill({contentType:'text/html',body:'<body>YouTube test placeholder</body>'}));
 await page.goto('http://127.0.0.1:8081/');
 await page.evaluate(()=>window.syncFromServer(true));
 assert.equal(await page.locator('#mosque').textContent(),'Masjid Uji Tampilan');
 async function update(patch){
   cfg={...cfg,...patch,updatedAt:cfg.updatedAt+1};
   await page.evaluate(()=>window.syncFromServer(true));
 }
 async function assertInfo(frame,expected,w,h){
   assert.equal(await page.locator('#slideBadge').textContent(),expected,JSON.stringify({frame,w,h,expected}));
   const metrics=await page.evaluate(()=>{
     const visible=id=>{let e=document.getElementById(id),s=getComputedStyle(e),r=e.getBoundingClientRect();return !e.hidden&&s.display!=='none'&&r.width>0&&r.height>0;};
     const bounds=s=>{let r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.right,r.bottom,r.width,r.height];};
     return {visible:visible('infoStage'),clock:visible('clockStage'),youtube:visible('youtubeStage'),video:visible('videoStage'),
       card:bounds('.info-card'),body:bounds('.info-card-body'),stage:bounds('.stage-area'),
       header:bounds('.topbar'),prayer:bounds('#times'),ticker:bounds('.ticker'),
       text:document.querySelector('#slideContent').innerText.trim()};
   });
   assert.ok(metrics.visible&&!metrics.clock&&!metrics.youtube&&!metrics.video,JSON.stringify({frame,w,h,metrics}));
   assert.ok(metrics.text.length>0,frame);
   for(const [name,r] of Object.entries(metrics).filter(([,v])=>Array.isArray(v))){
     assert.ok(r[0]>=-1&&r[1]>=-1&&r[2]<=w+1&&r[3]<=h+1&&r[4]>0&&r[5]>0,JSON.stringify({frame,w,h,name,r}));
   }
   assert.ok(metrics.body[5]>10&&metrics.card[1]>=metrics.stage[1]-1&&metrics.card[3]<=metrics.stage[3]+1,JSON.stringify({frame,w,h,metrics}));
   assert.ok(metrics.card[1]>=metrics.header[3]-1,JSON.stringify({frame,w,h,metrics}));
 }
 for(const [w,h] of [[1280,720],[1920,1080],[854,480],[640,360]]){
   await page.setViewportSize({width:w,height:h});
   for(const frameStyle of frames){
     await update({frameStyle,displayMode:'background'});
     await update({displayMode:'auto'});
     await assertInfo(frameStyle,slides[0],w,h);
     if(w===1280)await page.screenshot({path:path.join(output,frameStyle+'-info.png')});
     for(let i=1;i<slides.length;i++){
       await page.clock.runFor(2000);
       await update({message:'Sinkron tanpa memulai ulang'});
       await page.clock.runFor(3000);
       await assertInfo(frameStyle,slides[i],w,h);
     }
   }
 }
 // New optional layout: the information stage actually covers the TV, and the
 // original frame remains available on return. Check real layout at four TV sizes.
 const fullFrames=[...frames,'serambi'];
 const checkFullscreen=async(w,h,label)=>{
   assert.equal(await page.locator('#screen').getAttribute('data-info-fullscreen'),'true');
   assert.equal(await page.locator('#slideBadge').textContent(),label);
   const m=await page.evaluate(()=>{
     const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height};};
     const stage=box('stageArea'),info=box('infoStage'),header=box('fullInfoHeader'),footer=box('fullInfoFooter'),body=box('slideContent');
     const hit=document.elementFromPoint(innerWidth/2,innerHeight/2);
     return {stage,info,header,footer,body,topmost:!!hit?.closest('#infoStage'),clock:document.getElementById('fullInfoClock').textContent,prayer:document.getElementById('fullInfoPrayer').textContent};
   });
   assert.ok(m.topmost&&m.info.w>=w-8&&m.info.h>=h-8,JSON.stringify({w,h,label,m}));
   assert.ok(m.body.h>10&&m.header.h>0&&m.footer.h>0&&m.header.bottom<=m.body.y+1&&m.body.bottom<=m.footer.y+1,JSON.stringify({w,h,label,m}));
   assert.ok(m.footer.bottom<=h+1&&m.footer.right<=w+1&&m.body.right<=w+1,JSON.stringify({w,h,label,m}));
   assert.match(m.clock,/^\d\d:\d\d:\d\d$/);
   assert.ok(m.prayer&&m.prayer!=='—');
 };
 for (const [w,h] of [[1280,720],[1920,1080],[854,480],[640,360]]) {
   await page.setViewportSize({width:w,height:h});
   for (const frameStyle of fullFrames) {
     await update({frameStyle,displayMode:'background',infoLayout:'fullscreen',kajianAgenda:'Ahad | Subuh | Ustadz Ahmad | Akhlak',donasiRekening:'Rekening uji',nasihatIsi:'Nasihat uji',youtube:''});
     await update({displayMode:'info'});
     const fullSlides=[frameStyle==='serambi'?'LAPORAN KEUANGAN MASJID':slides[0],'DONASI MASJID','PESAN UNTUK JAMAAH',slides[1],slides[2],'JADWAL KAJIAN MASJID',...slides.slice(3)];
     for(const label of fullSlides) {
       await checkFullscreen(w,h,label);
       if(w===1280&&frameStyle==='serambi'&&['LAPORAN KEUANGAN MASJID','DONASI MASJID','JADWAL KAJIAN MASJID','PENGUMUMAN MASJID'].includes(label)) {
         await page.screenshot({path:path.join(output,'full-'+fullSlides.indexOf(label)+'.png')});
       }
       await page.clock.runFor(5000);
     }
     await update({displayMode:'background'});
     assert.equal(await page.locator('#screen').getAttribute('data-info-fullscreen'),'false');
     assert.equal(await page.locator('#screen').getAttribute('data-frame'),frameStyle);
   }
 }
 // Countdown is always on top of fullscreen information. Use a time exactly
 // five minutes ahead in TV-local time, then trigger iqomah on the current minute.
 await page.setViewportSize({width:1280,height:720});
 const time=await page.evaluate(()=>{const d=new Date(),fmt=d=>[d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');return {current:fmt(d),next:fmt(new Date(d.getTime()+5*60000)),later:fmt(new Date(d.getTime()+60*60000))};});
 await update({frameStyle:'classic',infoLayout:'fullscreen',displayMode:'info',times:[time.next,time.later,time.later,time.later,time.later,time.later]});
 await page.clock.runFor(1000);
 assert.ok(await page.locator('#serambiCountdown').isVisible());
 assert.ok(await page.evaluate(()=>!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#serambiCountdown')));
 await update({times:[time.current,time.later,time.later,time.later,time.later,time.later],iq:['5','0','0','0','0','0']});
 await page.clock.runFor(1000);
 assert.ok(await page.locator('#iqomahOverlay').isVisible());
 assert.ok(await page.evaluate(()=>!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#iqomahOverlay')));
 await update({infoLayout:'panel',kajianAgenda:'',donasiRekening:'',nasihatIsi:'',times:initial.times,iq:initial.iq});
 await update({displayMode:'youtube',youtube:'https://youtu.be/abcdefghijk'});
 assert.ok(await page.locator('#youtubeStage').isVisible());
 assert.ok(!(await page.locator('#infoStage').isVisible()));
 await update({displayMode:'info'});
 assert.ok(await page.locator('#infoStage').isVisible());
 assert.ok(!(await page.locator('#youtubeStage').isVisible()));
 assert.deepEqual(errors,[]);
 console.log('Verified 7 legacy frames and 8 fullscreen frames × 4 TV resolutions; all slides, clock return, live config, countdown and iqomah priority.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
