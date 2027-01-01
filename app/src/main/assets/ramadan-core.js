/* Ramadan v1: isolated calendar settings. No network or credentials. */
(function(root){
  'use strict';
  const labels=['Imsak','Subuh','Terbit','Dzuhur','Asar','Maghrib / berbuka','Isya','Tarawih'];
  const time=/^([01]\d|2[0-3]):[0-5]\d$/;
  const photo=/^[a-f0-9]{32}\.jpg$/;
  const modes=['combined','schedule','poster','alternate','calendar'];
  const kinds=['Kultum Tarawih','Kajian Subuh','Kajian menjelang berbuka','Pengajian','Lainnya'];
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  function dateAt(start,i=0){
    if(typeof start!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(start))return null;
    const [y,m,d]=start.split('-').map(Number), v=new Date(y,m-1,d,12);
    if(dateKey(v)!==start)return null;
    v.setDate(v.getDate()+i); return v;
  }
  const blank=()=>({times:Array(8).fill(''),name:'',theme:'',kind:kinds[0],eventTime:'',photo:'',photoType:'portrait'});
  const fresh=()=>({enabled:false,start:'',days:30,mode:'combined',duration:15,countdown:true,imsakOffset:10,rows:Array.from({length:30},blank)});
  const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
  const text=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
  const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  function parse(raw){
    if(raw==='')return fresh();
    if(typeof raw!=='string'||raw.length>20000)return null;
    try {
      if(encodeURIComponent(raw).replace(/%[0-9A-F]{2}/gi,'x').length>24000)return null;
      const p=JSON.parse(raw);
      if(!exact(p,['enabled','start','days','mode','duration','countdown','imsakOffset','rows'])||
        typeof p.enabled!=='boolean'||typeof p.countdown!=='boolean'||!(p.start===''&&!p.enabled||dateAt(p.start))||
        ![29,30].includes(p.days)||!modes.includes(p.mode)||!integer(p.duration,5,120)||!integer(p.imsakOffset,5,30)||
        !Array.isArray(p.rows)||p.rows.length!==p.days)return null;
      for(const r of p.rows){
        if(!exact(r,['times','name','theme','kind','eventTime','photo','photoType'])||
          !Array.isArray(r.times)||r.times.length!==8||!r.times.every(t=>typeof t==='string'&&(t===''||time.test(t)))||
          !text(r.name,80)||!text(r.theme,120)||!kinds.includes(r.kind)||
          typeof r.eventTime!=='string'||!(r.eventTime===''||time.test(r.eventTime))||
          typeof r.photo!=='string'||!(r.photo===''||photo.test(r.photo))||!['portrait','poster'].includes(r.photoType))return null;
      }
      return p;
    }catch(_){return null;}
  }
  function dayIndex(p,now){
    if(!p||!p.enabled||!p.start)return -1;
    const a=dateAt(p.start); if(!a)return -1;
    const i=Math.round((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
    return i>=0&&i<p.days?i:-1;
  }
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const formatMin=n=>{n=(n+1440)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
  function prayers(row,base){return base.map((t,i)=>row?.times[i+1]||t);}
  function daily(p,row,base){
    const v=prayers(row,base);
    return [row.times[0]||formatMin(minutes(v[0])-p.imsakOffset),...v,row.times[7]||'—'];
  }
  function remaining(p,now,getBase){
    const i=dayIndex(p,now);if(i<0||!p.countdown)return null;
    for(let j=i;j<=Math.min(i+1,p.days-1);j++){
      const d=dateAt(p.start,j),t=daily(p,p.rows[j],getBase(d));
      const candidates=[[t[0],'Menuju imsak'],[t[5],'Menuju berbuka']].map(([value,label])=>{
        const at=new Date(d);at.setHours(Math.floor(minutes(value)/60),minutes(value)%60,0,0);
        return {label,seconds:Math.ceil((at-now)/1000)};
      }).filter(x=>x.seconds>=0).sort((a,b)=>a.seconds-b.seconds);
      if(candidates.length)return candidates[0];
    }
    return null;
  }
  root.MasjidRamadanCore={labels,kinds,modes,blank,fresh,parse,dateAt,dateKey,dayIndex,daily,prayers,remaining};
})(typeof window==='undefined'?globalThis:window);
