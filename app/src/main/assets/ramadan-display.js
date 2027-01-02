/* TV overlay. The normal clock, video and iqomah stages remain owned by app.js. */
(function(){
  'use strict';
  const core=window.MasjidRamadanCore;
  const el=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const monthNames=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  const dayNames=['Min','Sen','Sel','Rab','Kam','Jum','Sab'];
  const headings=['Imsak','Subuh','Terbit','Dhuha','Dzuhur','Asar','Buka','Isya','Tarawih'];
  const dateLabel=d=>d.getDate()+' '+monthNames[d.getMonth()];
  function yearTitle(start){
    let islamicYear='';
    try {islamicYear=new Intl.DateTimeFormat('en-u-ca-islamic-umalqura',{year:'numeric'}).formatToParts(start).find(x=>x.type==='year')?.value||'';}catch(_){}
    return (islamicYear?islamicYear+' H / ':'')+start.getFullYear();
  }
  function monthCalendar(p,today,getBase,getDhuha,cfg){
    const start=core.dateAt(p.start),end=core.dateAt(p.start,p.days-1);
    const table=(from,to)=>{
      const rows=[];
      for(let j=from;j<to;j++){
        const d=core.dateAt(p.start,j),t=core.daily(p,p.rows[j],getBase(d));
        t.splice(3,0,getDhuha?getDhuha(d,t[2]):'—');
        rows.push('<tr'+(j===today?' class="ram-today" aria-current="date"':'')+'><th scope="row">'+(j+1)+'</th><td class="ram-day-date" title="'+esc(core.dateKey(d))+'">'+esc(dayNames[d.getDay()]+' '+dateLabel(d))+'</td>'+t.map((v,k)=>'<td'+([0,6].includes(k)?' class="ram-emphasis"':'')+'>'+esc(v)+'</td>').join('')+'</tr>');
      }
      return '<table aria-label="Jadwal Ramadan hari '+(from+1)+' sampai '+to+'"><colgroup><col class="ram-col-day"><col class="ram-col-date"><col span="9"></colgroup><thead><tr><th scope="col" aria-label="Hari Ramadan" title="Hari Ramadan">Ke</th><th scope="col">Hari / Tgl</th>'+headings.map(x=>'<th scope="col" title="'+esc(x)+'">'+esc(x==='Tarawih'?'Tarw.':x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
    };
    const half=Math.ceil(p.days/2);
    const source=cfg.scheduleMode==='auto'?'Hisab otomatis sesuai lokasi dan koreksi TV':'Mengikuti jadwal manual TV';
    const zone={7:'WIB',8:'WITA',9:'WIT'}[cfg.timezone]||'';
    return '<div class="ram-calendar ram-month"><div class="ram-month-tables">'+table(0,half)+table(half,p.days)+'</div><div class="ram-month-note"><span>'+esc(dateLabel(start)+' – '+dateLabel(end)+' '+end.getFullYear()+' · '+p.days+' hari'+(zone?' · '+zone:''))+'</span><span>'+esc(source)+' · Dhuha perkiraan hisab · Verifikasi jadwal resmi setempat</span></div></div>';
  }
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
  function render(cfg,now,getBase,getDhuha){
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
    const base=getBase(now);
    const values=core.daily(p,r,base);
    const key=JSON.stringify([raw,i,mode,cfg.mosque,cfg.location,values,cfg.scheduleMode,cfg.latitude,cfg.longitude,cfg.timezone,cfg.offsets,cfg.times]);
    if(key!==lastKey){
      lastKey=key;
      const cards=values.map((t,k)=>'<div class="ram-prayer '+([0,5].includes(k)?'ram-important':'')+'"><span>'+esc(core.labels[k])+'</span><strong>'+esc(t)+'</strong></div>').join('');
      let content='';
      if(mode==='calendar'){
        content=monthCalendar(p,i,getBase,getDhuha,cfg);
      }else{
        content=(mode==='poster'?'':'<div class="ram-prayers">'+cards+'</div>')+(mode==='combined'||mode==='poster'?posterHtml:'');
      }
      screen.dataset.ramadanMode=mode;
      el('ramadanName').textContent=mode==='calendar'?'Jadwal Imsakiyah Ramadan '+yearTitle(core.dateAt(p.start)):(cfg.mosque||'Masjid');
      el('ramadanDate').textContent=mode==='calendar'?[cfg.mosque||'Masjid',cfg.location].filter(Boolean).join(' · '):(i+1)+' Ramadan · '+now.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
      el('ramadanContent').innerHTML=content;
    }
    el('ramadanClock').textContent=now.toLocaleTimeString('id-ID',{hour12:false}).replace(/\./g,':');
    const remaining=core.remaining(p,now,getBase),footer=el('ramadanCountdown');
    footer.hidden=!remaining;
    if(remaining){el('ramadanNext').textContent=remaining.label;el('ramadanRemaining').textContent=hours(remaining.seconds);}
  }
  window.MasjidRamadan={active,row,render};
})();
