const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../app/src/main/assets');
const row=()=>({times:Array(8).fill(''),name:'',theme:'',kind:'Kultum Tarawih',eventTime:'',photo:'',photoType:'portrait'});
const plan={enabled:true,start:'2027-02-08',days:30,mode:'combined',duration:5,countdown:true,imsakOffset:10,rows:Array.from({length:30},row)};
Object.assign(plan.rows[0],{name:'Ustadz Ahmad Hidayat, Lc.',theme:'Menjaga keikhlasan dan keberkahan Ramadan',eventTime:'19:25',photo:'a'.repeat(32)+'.jpg'});
const cfg={ramadanVersion:1,ramadanPlan:JSON.stringify(plan),configVersion:2,videoVersion:1,signageVersion:1,fullscreenVersion:1,mosque:'Masjid Uji Ramadan',location:'Surabaya',frameStyle:'classic',displayMode:'background',scheduleMode:'manual',times:['04:20','05:36','11:45','15:00','18:00','19:12'],iq:['0','0','0','0','5','0'],offsets:Array(6).fill('0'),serverPhotos:[],serverVideos:[],updatedAt:1,pairingPin:'1234'};
const banner=path.resolve(__dirname,'../app/src/main/res/drawable-xhdpi/banner.png'), origin='http://192.168.1.50:8081';
(async()=>{
 const launch={headless:true,args:['--no-sandbox']};
 if(fs.existsSync('/usr/bin/google-chrome'))launch.executablePath='/usr/bin/google-chrome';
 else if(fs.existsSync('/usr/bin/chromium'))launch.executablePath='/usr/bin/chromium';
 const browser=await chromium.launch(launch);
 const errors=[];
 try{
 const page=await browser.newPage({viewport:{width:1280,height:720},timezoneId:'Asia/Jakarta'});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(origin+'/**',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname==='/api/config')return route.fulfill({json:cfg});
   if(u.pathname==='/api/pair')return route.fulfill({json:{paired:true,mosque:cfg.mosque}});
   if(u.pathname==='/api/ramadan/plan'){
      const body=route.request().postDataJSON();
      if(body.base!==cfg.ramadanPlan)return route.fulfill({status:409,json:{ok:false,error:'Jadwal berubah'}});
      cfg.ramadanPlan=body.plan;cfg.updatedAt++;return route.fulfill({json:{ok:true}});
   }
   if(u.pathname==='/api/ramadan/photo'){
      assert.match(route.request().postDataJSON().dataUrl,/^data:image\/jpeg;base64,/);
      return route.fulfill({json:{ok:true,id:'b'.repeat(32)+'.jpg'}});
   }
   if(u.pathname.startsWith('/ramadan-media/'))return route.fulfill({path:banner,contentType:'image/png'});
   if(u.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,photos:[],videos:[]}});
   const f=path.join(assets,u.pathname==='/'?'index.html':u.pathname==='/remote'?'remote.html':u.pathname.slice(1));
   return fs.existsSync(f)&&fs.statSync(f).isFile()?route.fulfill({path:f}):route.fulfill({status:404,body:''});
 });
 await page.clock.install({time:new Date('2027-02-08T17:50:00+07:00')});
 await page.goto(origin+'/');await page.evaluate(()=>window.syncFromServer(true));await page.clock.runFor(1100);
 assert.ok(await page.locator('#ramadanStage').isVisible());assert.equal(await page.locator('#ramadanNext').textContent(),'Menuju berbuka');
 async function mode(m){plan.mode=m;cfg.ramadanPlan=JSON.stringify(plan);cfg.updatedAt++;await page.evaluate(()=>window.syncFromServer(true));await page.clock.runFor(1100);}
 fs.mkdirSync('display-test-screenshots',{recursive:true});
 for(const [w,h] of [[640,360],[854,480],[1280,720],[1920,1080]]){
  await page.setViewportSize({width:w,height:h});
  for(const m of ['combined','schedule','poster','calendar']){
    await mode(m);
    assert.equal(await page.locator('#ramadanStage').getAttribute('data-ramadan-mode'),m);
    const state=await page.locator('#ramadanStage').evaluate(e=>({width:e.clientWidth,height:e.clientHeight,sw:e.scrollWidth,sh:e.scrollHeight,topmost:!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#ramadanStage')}));
    assert.ok(state.topmost&&state.sw<=state.width+2&&state.sh<=state.height+2,JSON.stringify({w,h,m,state}));
    if(m==='calendar'){
      assert.equal(await page.locator('.ram-month tbody tr').count(),30);
      assert.equal(await page.locator('.ram-month tbody .ram-today').count(),1);
      assert.ok((await page.locator('.ram-month thead').first().innerText()).includes('Dhuha'));
      assert.equal(await page.locator('.ram-month tbody tr').first().locator('td').count(),10);
      assert.match(await page.locator('.ram-month tbody tr').first().locator('td').nth(4).textContent(),/^\d{2}:\d{2}$/);
      const bounds=await page.locator('.ram-month').evaluate(e=>[...e.querySelectorAll('th,td')].filter(c=>c.scrollWidth>c.clientWidth+2||c.scrollHeight>c.clientHeight+2).map(c=>({text:c.textContent,w:c.clientWidth,sw:c.scrollWidth,h:c.clientHeight,sh:c.scrollHeight})));
      assert.deepEqual(bounds,[],JSON.stringify({w,h,bounds}));
    }
    if(w===1280)await page.screenshot({path:'display-test-screenshots/ramadan-'+m+'.png'});
  }
 }
 // Actual astronomical calculation per calendar date; 29 days, manual correction
 // and changes to masjid location must be reflected without changing the base schedule mode.
 cfg.scheduleMode='auto';cfg.latitude=-6.18;cfg.longitude=106.82;cfg.timezone=7;
 plan.days=29;plan.rows.pop();plan.rows[4].times[0]='04:01';
 await page.setViewportSize({width:1280,height:720});await mode('calendar');
 const first=page.locator('.ram-month tbody tr').first(),last=page.locator('.ram-month tbody tr').last();
 assert.equal(await page.locator('.ram-month tbody tr').count(),29);
 assert.notEqual(await first.locator('td').nth(6).textContent(),await last.locator('td').nth(6).textContent());
 assert.equal(await page.locator('.ram-month tbody tr').nth(4).locator('td').nth(1).textContent(),'04:01');
 const jakarta=await first.locator('td').nth(2).textContent();
 cfg.latitude=-7.2575;cfg.longitude=112.7521;await mode('calendar');
 assert.notEqual(await first.locator('td').nth(2).textContent(),jakarta);
 await page.setViewportSize({width:720,height:1280});
 await page.screenshot({path:'display-test-screenshots/ramadan-calendar-portrait.png'});
 assert.equal(await page.locator('.ram-month tbody tr').count(),29);
 assert.ok(await page.locator('#ramadanStage').evaluate(e=>e.scrollHeight<=e.clientHeight+2&&e.scrollWidth<=e.clientWidth+2));
 // restore legacy fixture for iqamah tests
 plan.days=30;plan.rows.push(row());plan.rows[4].times[0]='';cfg.scheduleMode='manual';await page.setViewportSize({width:1280,height:720});
 await mode('alternate');assert.equal(await page.locator('#ramadanStage').getAttribute('data-ramadan-mode'),'schedule');
 await page.clock.runFor(5000);assert.equal(await page.locator('#ramadanStage').getAttribute('data-ramadan-mode'),'poster');
 await page.clock.setSystemTime(new Date('2027-02-08T18:00:00+07:00'));await page.clock.runFor(1100);
 assert.ok(await page.locator('#iqomahOverlay').isVisible());
 assert.ok(await page.evaluate(()=>!!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#iqomahOverlay')));
 plan.enabled=false;cfg.ramadanPlan=JSON.stringify(plan);cfg.updatedAt++;await page.evaluate(()=>window.syncFromServer(true));await page.clock.runFor(1100);
 assert.ok(!(await page.locator('#ramadanStage').isVisible()));assert.equal(await page.locator('#screen').getAttribute('data-stage'),'clock');assert.ok(await page.locator('.analog-clock-wrap').isVisible());
 await page.setViewportSize({width:390,height:844});await page.goto(origin+'/remote?pin=1234');
 await page.clock.runFor(2000);await page.waitForFunction(()=>document.body.dataset.ready==='true');
 await page.locator('[data-open-topic="ramadan"]').click();await page.locator('#ram_local_load').click();
 await page.locator('#ram_local_form').waitFor({state:'visible'});
 await page.locator('#ram_local_enabled').check();
 await page.locator('#ram_local_day').selectOption('1');
 await page.locator('#ram_local_name').fill('Ustadz Uji');
 await page.locator('#ram_local_time0').fill('04:11');
 await page.locator('#ram_local_time7').fill('19:45');
 await page.locator('#ram_local_file').setInputFiles(banner);
 await page.locator('#ram_local_photoState').filter({hasText:'diterima'}).waitFor();
 await page.locator('#ram_local_day').selectOption('0');await page.locator('#ram_local_day').selectOption('1');
 assert.equal(await page.locator('#ram_local_name').inputValue(),'Ustadz Uji');
 page.once('dialog',d=>d.accept());await page.locator('#ram_local_auto').click();
 assert.equal(await page.locator('#ram_local_time0').inputValue(),'');
 assert.equal(await page.locator('#ram_local_time7').inputValue(),'19:45');
 assert.equal(await page.locator('#ram_local_name').inputValue(),'Ustadz Uji');
 await page.locator('#ram_local_mode').selectOption('calendar');
 await page.locator('#ram_local_form .ram-save').click();await page.locator('#ram_local_status').filter({hasText:'Tersimpan di TV'}).waitFor();
 const saved=JSON.parse(cfg.ramadanPlan);assert.equal(saved.rows[1].photo,'b'.repeat(32)+'.jpg');assert.equal(saved.rows[1].times[0],'');assert.equal(saved.rows[1].times[7],'19:45');assert.equal(saved.mode,'calendar');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'display-test-screenshots/ramadan-remote.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('Ramadan: four display modes at four TV sizes, rotation, iqamah, restore, mobile calendar and photo upload.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
