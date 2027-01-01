/* TV overlay. The normal clock, video and iqomah stages remain owned by app.js. */
(function(){
  'use strict';
  const core=window.MasjidRamadanCore;
  const el=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let raw,plan,lastKey='',sequenceStart=0,lastSequence='';
  function current(value){if(value!==raw){raw=value;plan=core.parse(value)||core.fresh();lastKey='';}return plan||core.fresh();}
  function active(cfg,now){return core.dayIndex(current(cfg.ramadanPlan||''),now)>=0;}
  function row(cfg,now){const p=current(cfg.ramadanPlan||'');return p.rows[core.dayIndex(p,now)]||null;}
  function poster(r){
    const picture=r.photo?'<img class="ram-photo '+esc(r.photoType)+'" src="/ramadan-media/'+esc(r.photo)+'" alt="Foto atau poster pengajian">':'';
    if(!r.photo&&!r.name&&!r.theme&&!r.eventTime)return '';
    return '<article class="ram-poster">'+picture+'<div class="ram-event"><div class="ram-eyebrow">'+esc(r.kind)+'</div><h2>'+esc(r.name||'Pengajian Ramadan')+'</h2><p>'+esc(r.theme)+'</p><strong>'+esc(r.eventTime?'Pukul '+r.eventTime:'')+'</strong></div></article>';
  }
  const hours=s=>String(Math.floor(s/3600)).padStart(2,'0')+':'+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
  function render(cfg,now,getBase){
    const p=current(cfg.ramadanPlan||''),i=core.dayIndex(p,now),screen=el('ramadanStage');
    if(!screen)return;
    if(i<0){screen.hidden=true;lastKey='';lastSequence='';return;}
    screen.hidden=false;
    const r=p.rows[i],posterHtml=poster(r),seq=raw+'|'+i;
    if(seq!==lastSequence){lastSequence=seq;sequenceStart=now.getTime();}
    const step=Math.max(0,Math.floor((now.getTime()-sequenceStart)/(p.duration*1000)));
    let mode=p.mode;
    if(mode==='alternate')mode=posterHtml&&step%2?'poster':'schedule';
    if(!posterHtml&&(mode==='poster'||mode==='combined'))mode='schedule';
    const page=Math.floor(i/10)+(mode==='calendar'?step:0);
    const actualPage=page%Math.ceil(p.days/10);
    const base=getBase(now);
    const values=core.daily(p,r,base);
    const key=JSON.stringify([raw,i,mode,actualPage,cfg.mosque,cfg.location,values]);
    if(key!==lastKey){
      lastKey=key;
      const cards=values.map((t,k)=>'<div class="ram-prayer '+([0,5].includes(k)?'ram-important':'')+'"><span>'+esc(core.labels[k])+'</span><strong>'+esc(t)+'</strong></div>').join('');
      let content='';
      if(mode==='calendar'){
        const rows=[];
        for(let j=actualPage*10;j<Math.min((actualPage+1)*10,p.days);j++){
          const d=core.dateAt(p.start,j),t=core.daily(p,p.rows[j],getBase(d));
          rows.push('<tr'+(j===i?' class="ram-today"':'')+'><th>'+(j+1)+' · '+esc(core.dateKey(d).slice(5))+'</th>'+t.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>');
        }
        content='<div class="ram-calendar"><table><thead><tr><th>Ramadan / Tgl</th>'+core.labels.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table><small>Halaman '+(actualPage+1)+' / '+Math.ceil(p.days/10)+'</small></div>';
      }else{
        content=(mode==='poster'?'':'<div class="ram-prayers">'+cards+'</div>')+(mode==='combined'||mode==='poster'?posterHtml:'');
      }
      screen.dataset.ramadanMode=mode;
      el('ramadanName').textContent=cfg.mosque||'Masjid';
      el('ramadanDate').textContent=(i+1)+' Ramadan · '+now.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
      el('ramadanContent').innerHTML=content;
    }
    el('ramadanClock').textContent=now.toLocaleTimeString('id-ID',{hour12:false}).replace(/\./g,':');
    const remaining=core.remaining(p,now,getBase),footer=el('ramadanCountdown');
    footer.hidden=!remaining;
    if(remaining){el('ramadanNext').textContent=remaining.label;el('ramadanRemaining').textContent=hours(remaining.seconds);}
  }
  window.MasjidRamadan={active,row,render};
})();
