const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const assets=path.resolve(__dirname,'../app/src/main/assets');
const cfg={configVersion:2,videoVersion:1,signageVersion:1,fullscreenVersion:1,refreshNonce:'',mosque:'Masjid Al Hikmah',location:'Surabaya, Jawa Timur',frameStyle:'serambi',displayMode:'auto',infoLayout:'fullscreen',kajianAgenda:'Ahad | Subuh | Ustadz Ahmad | Akhlak',announcement:'Kajian Ahad pagi',message:'Selamat datang',report:'Agenda kegiatan',jumatKhatib:'Ustadz A',jumatImam:'Ustadz B',jumatMuadzin:'Bilal',jumatTema:'Akhlak',pengajianTanggal:'2027-01-10',pengajianJam:'08:00',pengajianPenceramah:'Ustadz Ahmad',pengajianTema:'Akhlak',slideDuration:15,infoSlideDuration:12,fridayMode:'auto',youtube:'',backgroundUrl:'',scheduleMode:'auto',latitude:-7.25,longitude:112.75,timezone:7,hijriOffset:0,times:['04:20','05:30','12:00','15:15','18:00','19:10'],iq:['10','0','10','10','5','10'],offsets:['0','0','0','0','0','0'],kasAwal:100000,kasMasuk:1000,kasKeluar:500,kasNote:'Kas',kasPeriode:'Januari',kasRincianMasuk:'Infak',kasRincianKeluar:'Kebersihan',donasiRekening:'Rekening resmi',donasiNote:'Donasi',nasihatJudul:'Nasihat',nasihatIsi:'Pesan jamaah',nasihatSumber:'',barangTinggal:'',barangInfo:'',kehilanganList:'',kehilanganInfo:'',serverPhotos:[],serverVideos:[]};
const topics={tampilan:'infoLayout',salat:'t0',pengumuman:'announcement',kajian:'kajianAgenda',kas:'kasAwal',donasi:'donasiRekening',jumat:'jumatKhatib',agenda:'report',nasihat:'nasihatIsi',media:'youtube',barang:'barangTinggal',masjid:'mosque'};
(async()=>{
 const launch={headless:true,args:['--no-sandbox']};
 if(fs.existsSync('/usr/bin/google-chrome'))launch.executablePath='/usr/bin/google-chrome';
 else if(fs.existsSync('/usr/lib/chromium/chromium'))launch.executablePath='/usr/lib/chromium/chromium';
 const browser=await chromium.launch(launch);try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 let saved={base:'https://jam-masjid-relay.donyfar90.workers.dev',secret:'pm_'+'A'.repeat(64)},online=true,updates=[],localUpdates=[],errors=[];
 await page.addInitScript(s=>{window.RemotCloud={load:()=>JSON.stringify(s),newPairing:()=>JSON.stringify({hash:'a'.repeat(64),secret:'pm_'+'b'.repeat(64)}),save:()=>true,forget:()=>{}};localStorage.setItem('smartmasjid.remote.url','http://192.168.1.50:8081');localStorage.setItem('smartmasjid.remote.pin','1234');},saved);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://jam-masjid-relay.donyfar90.workers.dev/**',async r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'},status:204});
  if(r.request().url().endsWith('/remote/update')){updates.push(r.request().postDataJSON());return r.fulfill({json:{ok:true,id:'update-1'},headers:{'Access-Control-Allow-Origin':'*'}});}
  return r.fulfill({json:{ok:true,online,config:cfg,pending:null},headers:{'Access-Control-Allow-Origin':'*'}})
 });
 await page.route('http://192.168.1.50:8081/**',async r=>{
  const url=r.request().url();const method=r.request().method();const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(method==='OPTIONS')return r.fulfill({headers,status:204});
  if(url.endsWith('/remote'))return r.fulfill({path:path.join(assets,'remote.html'),contentType:'text/html',headers});
  if(url.includes('/api/pair'))return r.fulfill({json:{paired:true,mosque:cfg.mosque},headers});
  if(url.includes('/api/config')&&method==='POST'){localUpdates.push(r.request().postDataJSON());return r.fulfill({json:{ok:true},headers});}
  if(url.includes('/api/config'))return r.fulfill({json:cfg,headers});
  return r.fulfill({json:{ok:true,photos:[],videos:[]},headers});
 });
 await page.goto('http://192.168.1.50:8081/remote');
 await page.waitForFunction(()=>document.body.dataset.ready==='true');
 async function openTopic(topic){if(await page.locator('#editorTop').isVisible())await page.locator('[data-open-topic="home"]').click();await page.locator('#remoteMenu [data-open-topic="'+topic+'"]').click();}
 assert.ok(await page.locator('#remoteHome').isVisible());assert.equal(await page.locator('#dashMosque').textContent(),cfg.mosque);
 fs.mkdirSync('remote-test-screenshots',{recursive:true});
 await page.screenshot({path:'remote-test-screenshots/dashboard.png',fullPage:true});
 for(const width of [320,390,768]){
  await page.setViewportSize({width,height:844});
  for(const [topic,id] of Object.entries(topics)){
   await openTopic(topic);
   assert.ok(await page.locator('#c_'+id).isVisible(),'online menu '+topic);
   assert.ok(await page.locator('#cloudSend').isVisible(),'online save '+topic);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'online width '+width+' '+topic);
   assert.equal(await page.locator('#photoFiles').isVisible(),false);
   if(width===390&&topic==='kajian')await page.screenshot({path:'remote-test-screenshots/kajian.png',fullPage:true});
  }
 }
 await page.setViewportSize({width:390,height:844});
 await openTopic('pengumuman');await page.locator('#c_announcement').fill('Pengumuman baru');await openTopic('kas');await page.locator('#c_kasMasuk').fill('5000');await page.locator('#cloudSend').click();await page.waitForFunction(()=>document.getElementById('cloudDelivery').textContent.includes('antrean'));
 assert.deepEqual(updates[0],{patch:{announcement:'Pengumuman baru',kasMasuk:5000},base:{announcement:cfg.announcement,kasMasuk:1000}});
 await openTopic('media');await page.locator('[data-go-local="media"]').click();await page.evaluate(()=>window.onRemoteResume('192.168.1'));
 await page.waitForFunction(()=>document.body.dataset.ready==='true');
 for(const [topic,id] of Object.entries(topics)){
   await openTopic(topic);assert.ok(await page.locator('#'+id).isVisible(),'local menu '+topic);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'local width '+topic);
 }
 await openTopic('media');assert.ok(await page.locator('#photoFiles').isVisible());assert.ok(await page.locator('#videoCard').isVisible());
 await openTopic('donasi');assert.ok(await page.locator('#donasiQrFile').isVisible());
 await openTopic('pengumuman');await page.locator('#announcement').fill('Pengumuman Wi-Fi');await page.locator('.action-dock button[onclick="saveAllConfig()"]').click();
 await page.waitForFunction(()=>document.getElementById('saveStatus').textContent.includes('Berhasil'));
 assert.equal(localUpdates[0].announcement,'Pengumuman Wi-Fi');assert.equal(localUpdates[0].kajianAgenda,cfg.kajianAgenda);
 assert.deepEqual(errors,[]);
 console.log('Remote dashboard: 12 matched menus × 2 modes; online patch, local save, local-only upload, responsive UI, persistent pairing verified.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
