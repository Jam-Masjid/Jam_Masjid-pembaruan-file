import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const asset=name=>readFileSync(new URL('../app/src/main/assets/'+name,import.meta.url),'utf8');
const html=asset('index.html'), js=asset('app.js'), css=asset('style.css')+asset('frame-enhancements.css')+asset('serambi.css'), remote=asset('remote.html');
const ids=['modern','panorama','left','right','heritage','digital','classic','serambi'];
test('all eight frame choices (seven original plus Serambi) are available and use the shared TV DOM',()=>{
 const choices=[...html.matchAll(/name="frameStyle" value="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(choices,ids);
 for(const id of ids) {
  assert.ok(html.includes('frame-thumb-'+id));
  assert.ok(css.includes('.frame-thumb-'+id)||id==='modern');
  if(id!=='modern')assert.ok(css.includes('[data-frame="'+id+'"]'));
  assert.ok(remote.includes('<option value="'+id+'"'));
 }
 for(const id of ['times','dateBar','countdownPill','clockStage','analogClock','tickerText','infoStage','youtubeStage','videoStage','localVideo','iqomahOverlay']){
  assert.equal([...html.matchAll(new RegExp('id="'+id+'"','g'))].length,1);
 }
 assert.ok(js.includes('el(\'screen\').dataset.frame = safeFrame(cfg.frameStyle)'));
 assert.ok(js.includes('frameStyle: safeFrame(document.querySelector'));
 assert.ok(css.includes('#screen[hidden] {display:none!important;}'));
});
