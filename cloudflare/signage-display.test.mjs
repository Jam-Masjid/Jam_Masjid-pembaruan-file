import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const asset = name => fs.readFileSync(new URL('../app/src/main/assets/'+name,import.meta.url),'utf8');
const s=asset('app.js');
const cut=(start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));
test('Serambi frame and optional slides preserve legacy content and safely render new content',()=>{
  const cfg={frameStyle:'classic',kasAwal:1000000,kasMasuk:500000,kasKeluar:250000,kasNote:'',message:'',announcement:'Info',report:'Kegiatan'};
  const context=vm.createContext({cfg,todayStr:()=> '2027-01-01',formatTanggalPengajian:()=>''});
  vm.runInContext(cut('  const rupiah','  const defaultLogoHtml')+cut('  const frameStyles','  const getSettings')+cut('  const donationQrValid','  function readDonationQr')+cut('  function getInfoSlides()','  function renderCurrentInfoSlide()')+'\nthis.slides=getInfoSlides;this.safe=safeFrame;',context);
  assert.equal(context.slides()[0].badge,'LAPORAN KEUANGAN / KAS MASJID');
  assert.equal(context.slides().length,4);
  for(const key of ['modern','panorama','left','right','heritage','digital','classic','serambi'])assert.equal(context.safe(key),key);
  assert.equal(context.safe('unknown'),'classic');
  Object.assign(cfg,{frameStyle:'serambi',kasRincianMasuk:'<script>oops</script>',kasPeriode:'Periode uji',donasiRekening:'Rekening uji',donasiQr:'data:image/png;base64,AAAA',nasihatIsi:'Pesan uji'});
  const slides=context.slides();
  assert.equal(slides[0].badge,'LAPORAN KEUANGAN MASJID');
  assert(slides[0].html.includes('1.250.000'));
  assert(slides[0].html.includes('&lt;script&gt;'));
  assert.equal(slides[1].badge,'DONASI MASJID');
  assert(slides[1].html.includes('data:image/png;base64,AAAA'));
  assert.equal(slides[2].badge,'PESAN UNTUK JAMAAH');
  cfg.donasiQr='javascript:alert(1)';
  assert(!context.slides()[1].html.includes('javascript:'));
  cfg.donasiRekening='';
  assert(!context.slides().some(x=>x.badge==='DONASI MASJID'));
});
test('new remote and TV controls have unique IDs and valid JavaScript syntax',()=>{
  for(const file of ['index.html','remote.html']){
    const html=asset(file);
    const ids=[...html.matchAll(/<[^>]+\sid="([^"]+)"/g)].map(m=>m[1]).filter(x=>!x.includes('$'+'{'));
    assert.equal(new Set(ids).size,ids.length);
    for(const id of ['kasPeriode','kasRincianMasuk','kasRincianKeluar','donasiRekening','donasiNote','nasihatJudul','nasihatIsi','nasihatSumber','donasiQrFile','donasiQrPreview'])assert(ids.includes(id),id);
    for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
  }
  new vm.Script(s);
});
