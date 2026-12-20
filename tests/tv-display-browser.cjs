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
 await update({displayMode:'youtube',youtube:'https://youtu.be/abcdefghijk'});
 assert.ok(await page.locator('#youtubeStage').isVisible());
 assert.ok(!(await page.locator('#infoStage').isVisible()));
 await update({displayMode:'info'});
 assert.ok(await page.locator('#infoStage').isVisible());
 assert.ok(!(await page.locator('#youtubeStage').isVisible()));
 assert.deepEqual(errors,[]);
 console.log('Verified 7 frames × 4 TV resolutions × 7 information slides; live config polling, direct mode switching, and no page errors.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
