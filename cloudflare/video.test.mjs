import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../app/src/main/assets/local-video.js',import.meta.url),'utf8');
function fixture(){
  const stage={hidden:true},clock={hidden:true},screen={dataset:{}},events={};
  const video={paused:true,muted:false,src:'',loads:0,load(){this.loads++;},pause(){this.paused=true;},play(){this.paused=false;return Promise.resolve();},getAttribute(){return this.src;},hasAttribute(){return !!this.src;},removeAttribute(){this.src='';},addEventListener(name,callback){events[name]=callback;}};
  const window={};
  vm.runInNewContext(src,{window,document:{getElementById:id=>({videoStage:stage,localVideo:video,clockStage:clock,screen})[id]}});
  const list=['a','b'].map(x=>({id:x.repeat(32)+'__video.mp4',url:'/videos/'+x.repeat(32)+'__video.mp4'}));
  return {player:window.MasjidVideo,stage,video,clock,events,list};
}
test('playlist rejects unsafe URLs, plays local videos silently, and preserves playback on repeated config sync',async()=>{
 const {player,video,stage,events,list}=fixture();
 assert.equal(player.show([{id:list[0].id,url:'https://unsafe.test/file.mp4'}]),false);
 assert.equal(player.show(list),true);
 assert.equal(stage.hidden,false);
 assert.equal(video.src,list[0].url);
 assert.equal(video.muted,true);
 assert.equal(video.loads,1);
 player.show(list);assert.equal(video.loads,1);
 events.ended();assert.equal(video.src,list[1].url);
 player.syncPause(true);assert.equal(video.paused,true);
 await new Promise(resolve=>setImmediate(resolve));
 player.syncPause(false);assert.equal(video.paused,false);
 player.hide();assert.equal(stage.hidden,true);assert.equal(video.src,'');
});
test('playback error advances the playlist and returns to clock if all files fail',()=>{
 const {player,video,screen,clock,stage,events,list}=fixture();
 player.show(list);events.error();assert.equal(video.src,list[1].url);
 events.error();assert.equal(stage.hidden,true);assert.equal(clock.hidden,false);
 assert.equal(player.show([]),false);
});
