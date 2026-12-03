/* บัญชีรายรับ-รายจ่าย — เวอร์ชันแชร์
 * ข้อมูลของแต่ละคนเก็บในเครื่อง (IndexedDB) และซิงก์ไป Google Drive ของคนนั้นเอง
 * ใช้สิทธิ์ drive.file = แอปเห็นเฉพาะไฟล์ที่แอปสร้างเอง ไม่เห็นไฟล์อื่นใน Drive
 */
'use strict';
const CFG = window.APP_CONFIG || {};
const $ = id => document.getElementById(id);
const TH_M = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const TH_MONTH = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const fmt = n => (Number(n)||0).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt0 = n => (Number(n)||0).toLocaleString('th-TH',{maximumFractionDigits:0});
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => { const d=new Date(); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,10); };
const num = v => parseFloat(String(v==null?'':v).replace(/,/g,''))||0;
const now = () => Date.now();
const thDate = ymd => { const [y,m,d]=ymd.split('-').map(Number); return `${d} ${TH_MONTH[m-1]} ${y+543}`; };

function toast(msg, ms=2600){ const t=$('toast'); t.textContent=msg; t.style.display='block'; clearTimeout(t._h); t._h=setTimeout(()=>t.style.display='none',ms); }
function busy(msg){ $('ov-box').innerHTML='<div class="spin"></div>'+esc(msg); $('overlay').style.display='flex'; }
function done(html){ if(!html){ $('overlay').style.display='none'; return; } $('ov-box').innerHTML=html; $('overlay').style.display='flex'; }

/* ===================== ค่าตั้งต้น ===================== */
const DEFAULT_CATEGORIES = [
  ['อาหาร/เครื่องดื่ม','ส่วนตัว',''],['ของใช้ในบ้าน','ส่วนตัว',''],['เดินทาง/น้ำมัน','ส่วนตัว',''],['ค่าน้ำ/ค่าไฟ','ส่วนตัว',''],
  ['ค่าโทรศัพท์/อินเทอร์เน็ต','ส่วนตัว',''],['ค่าเช่า','ส่วนตัว',''],['ค่ารักษาพยาบาล','ส่วนตัว',''],['การศึกษา','ส่วนตัว',''],
  ['ผ่อนชำระ/หนี้','ส่วนตัว',''],['ซื้อสินค้า/วัตถุดิบ (ธุรกิจ)','ธุรกิจ',''],['ค่าจ้าง/ค่าแรง (ธุรกิจ)','ธุรกิจ',''],
  ['ค่าขนส่ง (ธุรกิจ)','ธุรกิจ',''],['ซ่อมบำรุง (ธุรกิจ)','ธุรกิจ',''],['ค่าใช้จ่ายสำนักงาน (ธุรกิจ)','ธุรกิจ',''],
  ['เบี้ยประกันชีวิต','ส่วนตัว','LIFE'],['เบี้ยประกันสุขภาพตนเอง','ส่วนตัว','HEALTH'],['เบี้ยประกันสุขภาพบิดามารดา','ส่วนตัว','HEALTH_PARENT'],
  ['เบี้ยประกันชีวิตแบบบำนาญ','ส่วนตัว','PENSION'],['ประกันสังคม (ม.39/40)','ส่วนตัว','SSO'],['ซื้อกองทุน RMF','ส่วนตัว','RMF'],
  ['ซื้อกองทุน SSF','ส่วนตัว','SSF'],['ซื้อกองทุน Thai ESG','ส่วนตัว','THAIESG'],['ออมเงิน กอช.','ส่วนตัว','NSF'],
  ['ดอกเบี้ยเงินกู้ซื้อบ้าน','ส่วนตัว','HOME'],['ค่าฝากครรภ์/คลอดบุตร','ส่วนตัว','PREG'],['เงินบริจาคทั่วไป','ส่วนตัว','DONATE'],
  ['บริจาคการศึกษา/กีฬา/รพ.รัฐ (2 เท่า)','ส่วนตัว','DONATE2'],['ซื้อสินค้าตามมาตรการรัฐ (e-Tax)','ส่วนตัว','GOVSHOP'],['อื่นๆ','ส่วนตัว','']
].map(([name,purpose,ded])=>({name,purpose,ded}));

const DEFAULT_DEDUCTIONS = [
  ['LIFE','เบี้ยประกันชีวิต',100000,null,'LIFEHEALTH',100000],
  ['HEALTH','เบี้ยประกันสุขภาพตนเอง',25000,null,'LIFEHEALTH',100000],
  ['HEALTH_PARENT','เบี้ยประกันสุขภาพบิดามารดา',15000,null,'',null],
  ['PENSION','เบี้ยประกันชีวิตแบบบำนาญ',200000,0.15,'RETIRE',500000],
  ['PVD','กองทุนสำรองเลี้ยงชีพ',500000,0.15,'RETIRE',500000],
  ['GPF','กบข.',500000,0.30,'RETIRE',500000],
  ['RMF','กองทุน RMF',500000,0.30,'RETIRE',500000],
  ['SSF','กองทุน SSF',200000,0.30,'RETIRE',500000],
  ['NSF','กอช.',30000,null,'RETIRE',500000],
  ['THAIESG','กองทุน Thai ESG',300000,0.30,'',null],
  ['SSO','เงินสมทบประกันสังคม',9000,null,'',null],
  ['HOME','ดอกเบี้ยเงินกู้ซื้อที่อยู่อาศัย',100000,null,'',null],
  ['PREG','ค่าฝากครรภ์และคลอดบุตร',60000,null,'',null],
  ['SOCIALENT','ลงทุนวิสาหกิจเพื่อสังคม',100000,null,'',null],
  ['GOVSHOP','มาตรการรัฐ (เช่น Easy e-Receipt)',0,null,'',null],
  ['DONATE2','บริจาคการศึกษา/กีฬา/รพ.รัฐ (2 เท่า)',null,0.10,'',null],
  ['DONATE','เงินบริจาคทั่วไป',null,0.10,'',null]
].map(([code,name,cap,pct,group,groupCap])=>({code,name,cap,pct,group,groupCap}));

const INC_TYPES = {'40(1)':'40(1) เงินเดือน ค่าจ้าง โบนัส','40(2)':'40(2) ค่านายหน้า/รับจ้างทั่วไป','40(3)':'40(3) ค่าลิขสิทธิ์',
  '40(4)':'40(4) ดอกเบี้ย/เงินปันผล','40(5)':'40(5) ค่าเช่าทรัพย์สิน','40(6)':'40(6) วิชาชีพอิสระ','40(7)':'40(7) รับเหมา',
  '40(8)':'40(8) ธุรกิจ/การค้า/อื่นๆ','LAND':'ขายที่ดิน/บ้าน (อสังหาริมทรัพย์)','OTHER':'รายรับที่ไม่ใช่เงินได้ (ยืม/โอนระหว่างบัญชี/ยกเว้น)'};

function newDB(){
  return { v:1, settings:{ owner:'', address:'', accounts:['เงินสดในมือ','บัญชีธนาคาร'],
    categories:DEFAULT_CATEGORIES, deductions:DEFAULT_DEDUCTIONS, updatedAt:0 },
    seq:{}, records:{}, tax:{}, folders:{}, updatedAt:0 };
}

/* ===================== IndexedDB ===================== */
const idb = {
  _db:null,
  open(){ if(this._db) return Promise.resolve(this._db);
    return new Promise((res,rej)=>{ const r=indexedDB.open('expense-share',1);
      r.onupgradeneeded=()=>{ r.result.createObjectStore('kv'); r.result.createObjectStore('blobs'); };
      r.onsuccess=()=>{ this._db=r.result; res(r.result); }; r.onerror=()=>rej(r.error); }); },
  async tx(store, mode, fn){ const db=await this.open(); return new Promise((res,rej)=>{ const t=db.transaction(store,mode); const s=t.objectStore(store); const out=fn(s); t.oncomplete=()=>res(out&&out.result); t.onerror=()=>rej(t.error); }); },
  get(store,key){ return this.tx(store,'readonly',s=>s.get(key)); },
  put(store,key,val){ return this.tx(store,'readwrite',s=>s.put(val,key)); },
  del(store,key){ return this.tx(store,'readwrite',s=>s.delete(key)); },
  clear(){ return Promise.all([this.tx('kv','readwrite',s=>s.clear()), this.tx('blobs','readwrite',s=>s.clear())]); }
};
let DB = newDB();
async function saveLocal(){ await idb.put('kv','db',DB); updSync(); }

/* ===================== Google sign-in (OAuth implicit, redirect) ===================== */
const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile';
const REDIRECT = new URL('./', location.href).href;
const AUTH = {
  get tok(){ try{ return JSON.parse(localStorage.getItem('es_tok')||'null'); }catch(e){ return null; } },
  set tok(v){ v ? localStorage.setItem('es_tok', JSON.stringify(v)) : localStorage.removeItem('es_tok'); },
  get email(){ return localStorage.getItem('es_email')||''; },
  valid(margin=3*60*1000){ const t=this.tok; return !!(t && t.exp - now() > margin); }
};
function signIn(hint){
  if(!CFG.CLIENT_ID || /ใส่_CLIENT_ID/.test(CFG.CLIENT_ID)) { toast('ผู้ดูแลยังไม่ได้ตั้งค่า CLIENT_ID ใน config.js',5000); return; }
  const state = Math.random().toString(36).slice(2);
  localStorage.setItem('es_state', state);
  const p = { client_id:CFG.CLIENT_ID, redirect_uri:REDIRECT, response_type:'token', scope:SCOPE,
    include_granted_scopes:'true', state };
  if(hint) p.login_hint = hint; else p.prompt = 'select_account';
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(p);
}
function readAuthRedirect(){
  if(!location.hash || location.hash.length<2) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  if(!h.get('access_token') && !h.get('error')) return null;
  history.replaceState(null,'',location.pathname+location.search);
  if(h.get('error')) return { error:h.get('error') };
  if(h.get('state') !== localStorage.getItem('es_state')) return { error:'state ไม่ตรงกัน' };
  AUTH.tok = { access_token:h.get('access_token'), exp: now() + (Number(h.get('expires_in'))||3600)*1000 };
  return { ok:true };
}
function formDirty(){ return !!($('f-amount').value || $('i-amount').value || shots.rec.length || shots.slip.length || shots.inc.length
  || ($('iv-quick')&&($('iv-quick').value||$('iv-amt').value||$('iv-qty').value||$('iv-famt').value||$('iv-units').value))); }
function maybeReauth(){
  // ต่ออายุการเข้าสู่ระบบอัตโนมัติ (ทุก ~1 ชม.) เฉพาะตอนที่ยังไม่ได้กรอกฟอร์มค้างไว้
  if(AUTH.email && navigator.onLine && !AUTH.valid(10*60*1000) && !formDirty()) { signIn(AUTH.email); return true; }
  return false;
}

/* ===================== Google Drive API ===================== */
async function gfetch(url, opt={}){
  if(!AUTH.valid(30*1000)) throw new Error('AUTH');
  opt.headers = Object.assign({ Authorization:'Bearer '+AUTH.tok.access_token }, opt.headers||{});
  const r = await fetch(url, opt);
  if(r.status===401){ AUTH.tok=null; throw new Error('AUTH'); }
  if(!r.ok){ const t=await r.text(); const e=new Error('Drive '+r.status+': '+t.slice(0,200)); e.status=r.status; throw e; }
  return r;
}
const DRIVE='https://www.googleapis.com/drive/v3/files', UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
const qesc = s => String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
async function dFind(name, parent, folder){
  const q = `name='${qesc(name)}' and '${parent}' in parents and trashed=false` + (folder?" and mimeType='application/vnd.google-apps.folder'":'');
  const r = await (await gfetch(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`)).json();
  return r.files && r.files[0] ? r.files[0].id : null;
}
async function dFolder(name, parent){
  const id = await dFind(name, parent, true); if(id) return id;
  const r = await (await gfetch(DRIVE+'?fields=id', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ name, mimeType:'application/vnd.google-apps.folder', parents:[parent] }) })).json();
  return r.id;
}
async function dUpload(blob, name, parent, mime, asMime){
  const meta = { name, parents:[parent] }; if(asMime) meta.mimeType = asMime;
  const fd = new FormData();
  fd.append('metadata', new Blob([JSON.stringify(meta)],{type:'application/json'}));
  fd.append('file', blob instanceof Blob ? blob : new Blob([blob],{type:mime}), name);
  return (await gfetch(UPLOAD+'?uploadType=multipart&fields=id,webViewLink', { method:'POST', body:fd })).json();
}
async function dUpdate(id, blob){
  return (await gfetch(`${UPLOAD}/${id}?uploadType=media&fields=id`, { method:'PATCH', body:blob })).json();
}
async function rootFolder(){
  let id = DB.folders['/'];
  if(id) return id;
  id = await dFolder(CFG.DRIVE_FOLDER || 'บัญชีรายรับ-รายจ่าย (แอป)', 'root');
  DB.folders['/'] = id; return id;
}
async function folderFor(rec){
  const [y,m] = rec.date.split('-').map(Number);
  const parts = [String(y+543), String(m).padStart(2,'0')+'-'+TH_MONTH[m-1]];
  if(rec.kind==='inc') parts.push('รายได้');
  let parent = await rootFolder(), path='';
  for(const p of parts){ path += '/'+p; if(!DB.folders[path]) DB.folders[path] = await dFolder(p, parent); parent = DB.folders[path]; }
  return parent;
}

/* ===================== Sync ===================== */
let syncing=false, syncErr='', syncAgain=false, dirtySeq=0;
function updSync(label){
  const el=$('sync'); if(!el) return;
  const p = Object.values(DB.records).filter(r=>(r.files||[]).some(f=>f.pending)||(r.pdf&&r.pdf.pending)).length;
  el.textContent = label || (!navigator.onLine ? '📴 ออฟไลน์' + (p?` · รอส่ง ${p}`:'')
    : syncErr ? '⚠️ ซิงก์ไม่สำเร็จ' : p ? `⏳ รอส่ง ${p} รายการ` : DB.dirty ? '⏳ รอซิงก์' : '☁️ ซิงก์แล้ว');
}
function mergeRemote(remote){
  if(!remote || !remote.records) return;
  for(const [id,rr] of Object.entries(remote.records)){
    const lr = DB.records[id];
    const localPending = lr && ((lr.files||[]).some(f=>f.pending) || (lr.pdf&&lr.pdf.pending));
    if(!lr || (!localPending && (rr.updatedAt||0) > (lr.updatedAt||0))) DB.records[id] = rr;
  }
  for(const [k,v] of Object.entries(remote.seq||{})) DB.seq[k] = Math.max(DB.seq[k]||0, v);
  if(remote.settings && (remote.settings.updatedAt||0) > (DB.settings.updatedAt||0)) DB.settings = remote.settings;
  for(const [y,t] of Object.entries(remote.tax||{})) if(!DB.tax[y] || (t.updatedAt||0) > (DB.tax[y].updatedAt||0)) DB.tax[y]=t;
  for(const [k,v] of Object.entries(remote.folders||{})) if(!DB.folders[k]) DB.folders[k]=v;
  if(remote.inv) mergeInv(remote.inv);
}
async function sync(){
  if(syncing){ syncAgain=true; return; } if(!navigator.onLine || !AUTH.valid(60*1000)) { updSync(); return; }
  syncing=true; updSync('🔄 กำลังซิงก์…'); syncErr='';
  try{
    const root = await rootFolder();
    let fid = DB.folders['#data'] || await dFind('app-data.json', root, false);
    if(fid){
      try{ mergeRemote(await (await gfetch(`${DRIVE}/${fid}?alt=media`)).json()); }
      catch(e){ if(e.status===404){ fid=null; } else throw e; }
    }
    // อัปโหลดรูป/PDF ที่ค้าง
    for(const r of Object.values(DB.records)){
      const items = (r.files||[]).filter(f=>f.pending); if(r.pdf && r.pdf.pending) items.push(r.pdf);
      if(!items.length) continue;
      let folder;
      try{ folder = await folderFor(r); }catch(e){ throw e; }
      for(const f of items){
        const b = await idb.get('blobs', f.key);
        if(!b){ f.pending=false; f.missing=true; continue; }
        let up;
        try{ up = await dUpload(b.blob, f.name, folder, b.mime); }
        catch(e){ if(e.status===404){ Object.keys(DB.folders).forEach(k=>{ if(k!=='#data') delete DB.folders[k]; }); folder = await folderFor(r); up = await dUpload(b.blob, f.name, folder, b.mime); } else throw e; }
        f.driveId=up.id; f.link=up.webViewLink; f.pending=false;
        await idb.del('blobs', f.key);
        r.updatedAt = now(); await saveLocal();
      }
    }
    DB.updatedAt = now(); DB.folders['#data'] = fid;
    const seqAtSnap = dirtySeq;
    const body = new Blob([JSON.stringify(DB)],{type:'application/json'});
    if(fid) await dUpdate(fid, body);
    else { const up = await dUpload(body,'app-data.json',root,'application/json'); DB.folders['#data']=up.id; }
    if(dirtySeq===seqAtSnap) DB.dirty=false; else syncAgain=true; // มีการแก้ไขระหว่างซิงก์ → ซิงก์ซ้ำ
    DB.lastSync=now();
    await saveLocal();
    refreshCurrent();
  }catch(e){
    syncErr = e.message==='AUTH' ? '' : e.message;
    if(e.message==='AUTH') maybeReauth(); else console.warn(e);
  }finally{ syncing=false; updSync(); if(syncAgain){ syncAgain=false; setTimeout(sync,300); } }
}
function markDirty(){ DB.dirty=true; dirtySeq++; }
window.addEventListener('online', ()=>{ updSync(); if(!maybeReauth()) sync(); });
window.addEventListener('offline', ()=>updSync());
document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='visible' && AUTH.email){ if(!maybeReauth()) sync(); } });

/* ===================== เลขที่เอกสาร ===================== */
function nextNo(prefix, ymd){
  const [y,m] = ymd.split('-').map(Number);
  const ym = String(y+543).slice(-2) + String(m).padStart(2,'0');
  const key = prefix+ym; let n = DB.seq[key]||0, id;
  do { n++; id = `${prefix}${ym}-${String(n).padStart(4,'0')}`; } while(DB.records[id]);
  DB.seq[key]=n; return id;
}

/* ===================== รูป/ไฟล์ ===================== */
const shots = { rec:[], slip:[], inc:[] };
let pickTarget='rec';
function pick(target, camera){ pickTarget=target; const el=camera?$('file-cam'):$('file-gal'); el.value=''; el.click(); }
async function onFiles(e){
  for(const f of [...e.target.files]){ try{ shots[pickTarget].push(await prepFile(f)); }catch(err){ toast('อ่านไฟล์ไม่ได้: '+err.message); } }
  renderShots();
}
function loadImage(src){ return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(new Error('ไม่ใช่ไฟล์รูป')); i.src=src; }); }
async function prepFile(file){
  if(file.type==='application/pdf'){
    if(file.size>10e6) throw new Error('PDF ใหญ่เกิน 10MB');
    return { blob:file, mime:'application/pdf', ext:'pdf', url:'' };
  }
  const url=URL.createObjectURL(file); const img=await loadImage(url);
  const max=1700, k=Math.min(1, max/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.round(img.naturalWidth*k), h=Math.round(img.naturalHeight*k);
  const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
  const cx=cv.getContext('2d'); cx.fillStyle='#fff'; cx.fillRect(0,0,w,h); cx.drawImage(img,0,0,w,h);
  URL.revokeObjectURL(url);
  const blob = await new Promise(r=>cv.toBlob(r,'image/jpeg',0.8));
  return { blob, mime:'image/jpeg', ext:'jpg', url:URL.createObjectURL(blob) };
}
function renderShots(){
  ['rec','slip','inc'].forEach(k=>{
    $('shots-'+k).innerHTML = shots[k].map((s,i)=>`<div class="shot">${s.mime==='application/pdf'?'📄 PDF':`<img src="${s.url}">`}<button onclick="shots.${k}.splice(${i},1);renderShots()">×</button></div>`).join('');
  });
  updateMethod();
}

/* ===================== ใบสำคัญจ่าย (วาดบน canvas → PDF) ===================== */
const A4 = { W:1240, H:1754 };
const isMark = ch => /[ัิ-ฺ็-๎]/.test(ch);
function wrap(ctx, text, maxW){
  const out=[]; let line='';
  let parts;
  if(window.Intl && Intl.Segmenter){ parts=[...new Intl.Segmenter('th',{granularity:'word'}).segment(String(text))].map(s=>s.segment); }
  else { parts=[]; for(const ch of String(text)){ if(parts.length && isMark(ch)) parts[parts.length-1]+=ch; else parts.push(ch); } }
  for(const p of parts){
    if(p==='\n'){ out.push(line); line=''; continue; }
    if(ctx.measureText(line+p).width > maxW && line){ out.push(line.trimEnd()); line=p.trimStart(); }
    else line+=p;
    while(ctx.measureText(line).width > maxW && line.length>1){ // คำยาวเกินบรรทัด
      let i=line.length-1; while(i>1 && ctx.measureText(line.slice(0,i)).width>maxW) i--;
      while(i>1 && isMark(line[i])) i--; out.push(line.slice(0,i)); line=line.slice(i);
    }
  }
  if(line) out.push(line);
  return out.length?out:[''];
}
function voucherCanvas(r, s){
  const {W,H}=A4, c=document.createElement('canvas'); c.width=W; c.height=H;
  const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,W,H); x.fillStyle='#111'; x.textBaseline='top';
  const F=(sz,w=400)=>{ x.font=`${w} ${sz}px Sarabun, "Noto Sans Thai", "Thonburi", sans-serif`; };
  const L=100, R=W-100; let y=80;
  const center=(t,sz,w,gap=1.45)=>{ F(sz,w); x.textAlign='center'; x.fillText(t,W/2,y); x.textAlign='left'; y+=sz*gap; };
  if(s.owner) center(s.owner,40,700);
  if(s.address) wrap((F(24),x), s.address, W-300).forEach(l=>center(l,24,400,1.35));
  y+=12; center('ใบสำคัญจ่าย',58,700,1.25); center('PAYMENT VOUCHER',22,400,1.8);
  F(28); x.textAlign='right'; x.fillText(`เลขที่ ${r.id}      วันที่ ${thDate(r.date)}`,R,y); x.textAlign='left'; y+=64;

  x.strokeStyle='#777'; x.lineWidth=2;
  const nRec=(r.files||[]).filter(f=>f.role==='receipt').length, nSlip=(r.files||[]).filter(f=>f.role==='slip').length;
  const info=[['จ่ายให้ (ผู้รับเงิน)',r.payee||'-'],['หมวดหมู่',`${r.category}  (${r.purpose})`],
    ['วิธีชำระ',r.method+(r.account?'   จากบัญชี: '+r.account:'')],['หลักฐานประกอบ',`${r.docType}   ใบเสร็จ ${nRec} / สลิป ${nSlip}`]];
  for(const [a,b] of info){
    F(26); const lines=wrap(x,b,R-L-340); const h=Math.max(60, 22+lines.length*36);
    x.strokeRect(L,y,R-L,h); x.beginPath(); x.moveTo(L+310,y); x.lineTo(L+310,y+h); x.stroke();
    F(26,600); x.fillText(a,L+18,y+14); F(26); lines.forEach((l,i)=>x.fillText(l,L+330,y+14+i*36)); y+=h;
  }
  y+=36;
  const cA=L+90, cB=R-280; // คอลัมน์: ลำดับ | รายการ | จำนวนเงิน
  const row=(a,b,c2,opt={})=>{
    F(26,opt.bold?700:400); const lines=wrap(x,b,cB-cA-30); const h=Math.max(60,22+lines.length*36);
    if(opt.bg){ x.fillStyle='#eef4f3'; x.fillRect(L,y,R-L,h); x.fillStyle='#111'; }
    x.strokeRect(L,y,R-L,h); x.beginPath(); x.moveTo(cA,y); x.lineTo(cA,y+h); x.moveTo(cB,y); x.lineTo(cB,y+h); x.stroke();
    x.textAlign='center'; x.fillText(a,(L+cA)/2,y+14); x.textAlign='left';
    lines.forEach((l,i)=>x.fillText(l,cA+16,y+14+i*36));
    x.textAlign='right'; x.fillText(c2,R-16,y+14); x.textAlign='left'; y+=h;
  };
  row('ลำดับ','รายการ','จำนวนเงิน (บาท)',{bold:true,bg:true});
  const vat=num(r.vat);
  row('1', r.description, fmt(r.amount-vat));
  if(vat) row('','ภาษีมูลค่าเพิ่ม',fmt(vat));
  row('','รวมทั้งสิ้น',fmt(r.amount),{bold:true});
  y+=20; F(28,700); x.textAlign='center'; x.fillText('( '+bahtText(r.amount)+' )',W/2,y); x.textAlign='left'; y+=60;
  if(r.note){ F(24); wrap(x,'หมายเหตุ: '+r.note,R-L).forEach(l=>{ x.fillText(l,L,y); y+=34; }); y+=10; }
  if(r.docType==='ไม่มีใบเสร็จ'){ F(24); wrap(x,'ข้าพเจ้าขอรับรองว่าได้จ่ายเงินตามรายการข้างต้นจริง โดยไม่สามารถเรียกใบเสร็จรับเงินจากผู้รับเงินได้',R-L).forEach(l=>{ x.fillText(l,L,y); y+=34; }); }
  // ช่องลงชื่อ
  let sy=Math.max(y+90, H-360); const colW=(R-L)/3;
  ['ผู้จ่ายเงิน','ผู้รับเงิน','ผู้อนุมัติ'].forEach((t,i)=>{
    const cx=L+colW*i+colW/2; F(24); x.textAlign='center';
    x.fillText('ลงชื่อ ....................................',cx,sy);
    x.fillText('( ....................................... )',cx,sy+44);
    x.fillText(t,cx,sy+88); x.fillText('วันที่ ......./......./.......',cx,sy+132);
  });
  x.textAlign='left'; F(18); x.fillStyle='#888';
  x.fillText(`${CFG.APP_NAME||''} · สร้างเมื่อ ${new Date().toLocaleString('th-TH')}`, L, H-60);
  return c;
}
async function attachCanvas(blob, title){
  const {W,H}=A4, c=document.createElement('canvas'); c.width=W; c.height=H;
  const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,W,H); x.fillStyle='#111'; x.textBaseline='top';
  x.font='700 28px Sarabun, sans-serif'; x.fillText(title,80,60);
  const url=URL.createObjectURL(blob); const img=await loadImage(url);
  const mw=W-160, mh=H-200, k=Math.min(mw/img.naturalWidth, mh/img.naturalHeight, 2.5);
  const w=img.naturalWidth*k, h=img.naturalHeight*k;
  x.drawImage(img,(W-w)/2,130,w,h); x.strokeStyle='#ccc'; x.strokeRect((W-w)/2,130,w,h);
  URL.revokeObjectURL(url); return c;
}
async function buildVoucherPdf(r, attachments){
  try{ await Promise.all([document.fonts.load('400 24px Sarabun'), document.fonts.load('700 24px Sarabun')]); }catch(e){}
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'mm', format:'a4', compress:true });
  doc.addImage(voucherCanvas(r, DB.settings).toDataURL('image/jpeg',0.88),'JPEG',0,0,210,297);
  let i=0;
  for(const a of attachments){
    i++;
    const title = `${a.role==='slip'?'หลักฐาน: สลิปโอนเงิน':'หลักฐาน: ใบเสร็จ/ใบกำกับภาษี'}  (${i}/${attachments.length})  แนบใบสำคัญจ่ายเลขที่ ${r.id}`;
    if(a.mime==='application/pdf'){ continue; } // PDF แนบแยกไฟล์ใน Drive
    doc.addPage(); doc.addImage((await attachCanvas(a.blob,title)).toDataURL('image/jpeg',0.85),'JPEG',0,0,210,297);
  }
  return doc.output('blob');
}
function bahtText(n){
  n=Math.round(Number(n)*100)/100; if(!isFinite(n)) return '';
  const neg=n<0; n=Math.abs(n); const baht=Math.floor(n), satang=Math.round((n-baht)*100);
  const D=['ศูนย์','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'], P=['','สิบ','ร้อย','พัน','หมื่น','แสน'];
  const six=(s,hi)=>{ s=s.replace(/^0+/,''); let o=''; const L=s.length;
    for(let i=0;i<L;i++){ const d=+s[i], p=L-1-i; if(!d) continue;
      if(p===0&&d===1&&(L>1||hi)) o+='เอ็ด'; else if(p===1&&d===1) o+='สิบ'; else if(p===1&&d===2) o+='ยี่สิบ'; else o+=D[d]+P[p]; }
    return o; };
  const read=s=> s.length>6 ? read(s.slice(0,-6))+'ล้าน'+six(s.slice(-6),true) : six(s,false);
  let t=''; if(baht>0) t+=read(String(baht))+'บาท';
  t += satang>0 ? six(String(satang),false)+'สตางค์' : (baht>0?'ถ้วน':'ศูนย์บาทถ้วน');
  return (neg?'ลบ':'')+t;
}

/* ===================== Navigation / segments ===================== */
let CURRENT='p-add';
function go(p){
  CURRENT=p;
  document.querySelectorAll('.page').forEach(s=>s.classList.toggle('on', s.id===p));
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on', b.dataset.p===p));
  window.scrollTo(0,0); refreshCurrent();
}
function refreshCurrent(){
  if(CURRENT==='p-list') renderList();
  if(CURRENT==='p-inc') renderIncList();
  if(CURRENT==='p-sum') renderSummary();
  if(CURRENT==='p-tax') loadTax();
  if(CURRENT==='p-set') { renderSettings(); renderPinSettings(); }
  if(CURRENT==='p-inv') renderInv();
}
function seg(id, onChange){
  const el=$(id);
  el.querySelectorAll('button').forEach(b=>b.onclick=()=>{ el.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); onChange&&onChange(b.dataset.v); });
  return { get:()=>el.querySelector('.on').dataset.v, set:v=>el.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.v===v)) };
}
function yearOptions(sel){ const y=new Date().getFullYear(); let h=''; for(let i=y+1;i>=y-5;i--) h+=`<option value="${i}" ${i===y?'selected':''}>พ.ศ. ${i+543}</option>`; $(sel).innerHTML=h; }
function monthOptions(sel){ $(sel).innerHTML='<option value="0">ทั้งปี</option>'+TH_M.map((m,i)=>`<option value="${i+1}" ${i===new Date().getMonth()?'selected':''}>${m}</option>`).join(''); }
const inPeriod = (r,y,m) => { const [ry,rm]=r.date.split('-').map(Number); return ry===y && (!m || rm===m); };

/* ===================== ฟอร์มรายจ่าย ===================== */
let purposeSeg, methodSeg, optSeg;
function fillLists(){
  const s=DB.settings;
  $('f-category').innerHTML = s.categories.map(c=>`<option>${esc(c.name)}</option>`).join('');
  const acc = s.accounts.map(a=>`<option>${esc(a)}</option>`).join('');
  $('f-account').innerHTML=acc; $('i-account').innerHTML=acc;
  $('f-ded').innerHTML = '<option value="">— ไม่ใช่รายการลดหย่อน —</option>' + s.deductions.map(d=>`<option value="${esc(d.code)}">${esc(d.name)}</option>`).join('');
  $('ownerName').textContent = s.owner || AUTH.email || CFG.APP_NAME;
  onCategory(); fillPayees();
}
function onCategory(){ const c=DB.settings.categories.find(x=>x.name===$('f-category').value); if(!c) return; purposeSeg.set(c.purpose==='ธุรกิจ'?'ธุรกิจ':'ส่วนตัว'); $('f-ded').value=c.ded||'';
  if(['RMF','SSF','THAIESG'].includes(c.ded)) toast('ซื้อกองทุนแนะนำให้บันทึกที่หน้า "ลงทุน" แทน ระบบจะนำไปลดหย่อนให้เอง (ถ้าบันทึกทั้งสองที่จะนับซ้ำ)',5000); }
function updateMethod(){
  if(!methodSeg) return;
  const m=methodSeg.get();
  $('slip-wrap').classList.toggle('hidden', m!=='โอน');
  $('slip-need').style.display = (m==='โอน' && !shots.slip.length) ? 'block':'none';
  const accs=DB.settings.accounts, cash=accs.find(a=>/สด/.test(a));
  if(m==='เงินสด' && cash) $('f-account').value=cash;
  if(m!=='เงินสด' && cash && $('f-account').value===cash){ const o=accs.find(a=>a!==cash); if(o) $('f-account').value=o; }
}
function onDocType(){
  const v=$('f-doctype').value;
  $('rec-wrap').style.display = v==='ไม่มีใบเสร็จ'?'none':'block';
  $('norec-hint').style.display = v==='ไม่มีใบเสร็จ'?'block':'none';
  $('vat-wrap').classList.toggle('hidden', !/ใบกำกับ|e-Tax/.test(v));
}
function rememberPayee(p){ if(!p) return; let a=JSON.parse(localStorage.getItem('es_payees')||'[]'); a=[p,...a.filter(x=>x!==p)].slice(0,40); localStorage.setItem('es_payees',JSON.stringify(a)); fillPayees(); }
function fillPayees(){ $('payees').innerHTML=JSON.parse(localStorage.getItem('es_payees')||'[]').map(p=>`<option value="${esc(p)}">`).join(''); }

async function storeFiles(id, list, role, label){
  const out=[];
  for(let i=0;i<list.length;i++){
    const s=list[i], key=`${id}/${role}${i}`;
    await idb.put('blobs', key, { blob:s.blob, mime:s.mime });
    out.push({ role, key, name:`${id}_${label}_${i+1}.${s.ext}`, mime:s.mime, pending:true });
  }
  return out;
}
async function saveExpense(){
  const amount=num($('f-amount').value);
  const r = { kind:'exp', date:$('f-date').value, amount, description:$('f-desc').value.trim(), payee:$('f-payee').value.trim(),
    category:$('f-category').value, purpose:purposeSeg.get(), ded:$('f-ded').value, docType:$('f-doctype').value,
    vat:num($('f-vat').value), method:methodSeg.get(), account:$('f-account').value, note:$('f-note').value.trim(), status:'ปกติ' };
  if(!r.date) return toast('กรุณาเลือกวันที่');
  if(!(amount>0)) return toast('กรุณาใส่จำนวนเงิน');
  if(!r.description) return toast('กรุณาใส่รายการ');
  const recShots = r.docType==='ไม่มีใบเสร็จ' ? [] : shots.rec;
  if(r.docType!=='ไม่มีใบเสร็จ' && !recShots.length) return toast('ถ่ายรูปใบเสร็จ หรือเลือก "ไม่มีใบเสร็จ"');
  if(r.method==='โอน' && !shots.slip.length) return toast('ชำระแบบโอน ต้องแนบสลิป');
  $('btn-save').disabled=true; busy('กำลังออกใบสำคัญจ่าย…');
  try{
    r.id = nextNo('PV', r.date); r.createdAt=r.updatedAt=now();
    r.files = [...await storeFiles(r.id, recShots, 'receipt', 'ใบเสร็จ'), ...await storeFiles(r.id, shots.slip, 'slip', 'สลิป')];
    const pdf = await buildVoucherPdf(r, [...recShots.map(s=>({...s,role:'receipt'})), ...shots.slip.map(s=>({...s,role:'slip'}))]);
    const pkey = `${r.id}/pdf`; await idb.put('blobs', pkey, { blob:pdf, mime:'application/pdf' });
    r.pdf = { role:'pdf', key:pkey, name:`${r.id}_ใบสำคัญจ่าย.pdf`, mime:'application/pdf', pending:true };
    DB.records[r.id]=r; markDirty(); await saveLocal();
    rememberPayee(r.payee);
    const url = URL.createObjectURL(pdf);
    done(`<div style="font-size:40px">✅</div><b>บันทึกแล้ว</b><p>ใบสำคัญจ่ายเลขที่<br><span class="big">${esc(r.id)}</span></p>
      <p><a class="btn sec" href="${url}" target="_blank">ดูใบสำคัญจ่าย PDF</a></p>
      <p class="hint">${navigator.onLine?'กำลังส่งไป Google Drive ของคุณ…':'ออฟไลน์อยู่ — จะส่งไป Drive อัตโนมัติเมื่อมีเน็ต'}</p>
      <button class="btn" onclick="done()">บันทึกรายการต่อไป</button>`);
    ['f-amount','f-desc','f-payee','f-note','f-vat'].forEach(i=>$(i).value='');
    shots.rec=[]; shots.slip=[]; renderShots();
    sync();
  }catch(e){ console.error(e); done(`<div style="font-size:40px">⚠️</div><p>${esc(e.message)}</p><button class="btn" onclick="done()">ปิด</button>`); }
  $('btn-save').disabled=false;
}

/* ===================== รายรับ ===================== */
function updateIncType(){
  const t=$('i-type').value;
  $('i-salary').classList.toggle('hidden', t!=='40(1)');
  $('i-land').classList.toggle('hidden', t!=='LAND');
  $('i-opt-card').classList.toggle('hidden', !(t==='LAND'||t==='40(4)'));
  const sep=optSeg.get()==='แยก';
  $('i-opt-hint').innerHTML = t==='LAND'
    ? (sep ? 'ภาษีที่จ่ายไว้ที่สำนักงานที่ดินถือเป็นภาษีสุดท้าย ไม่ต้องนำรายได้นี้ไปรวมใน ภ.ง.ด.90 (ขอคืนไม่ได้)'
           : 'นำมารวมกับเงินได้อื่นใน ภ.ง.ด.90 เป็นเงินได้ 40(8) หักค่าใช้จ่ายเหมาตามปีถือครอง และนำภาษีที่ดินมาเครดิต · ถ้าเลือกรวม ต้องรวมทุกแปลงที่ขายในปีนั้น')
    : (sep ? 'ภาษีที่ถูกหัก (ดอกเบี้ย 15% / ปันผล 10%) ถือเป็นภาษีสุดท้าย ไม่ต้องยื่นรวม'
           : 'นำมารวมยื่นปลายปีและนำภาษีที่ถูกหักมาเครดิต (เครดิตภาษีเงินปันผลยังไม่ได้คำนวณในแอป)');
}
async function saveIncome(){
  const t=$('i-type').value;
  const r = { kind:'inc', type:t, date:$('i-date').value, amount:num($('i-amount').value), payer:$('i-payer').value.trim(),
    description:$('i-desc').value.trim() || INC_TYPES[t], withholding:num($('i-wht').value),
    sso:t==='40(1)'?num($('i-sso').value):0, pvd:t==='40(1)'?num($('i-pvd').value):0,
    account:$('i-account').value, note:$('i-note').value.trim(), status:'ปกติ',
    option: t==='OTHER' ? 'ไม่ใช่เงินได้' : (t==='LAND'||t==='40(4)') ? optSeg.get() : 'รวม' };
  if(t==='LAND') r.land={ acquired:$('l-acq').value, years:+$('l-years').value||1, price:num($('l-price').value), appraisal:num($('l-appr').value), otherTax:num($('l-other').value), fee:num($('l-fee').value) };
  if(!r.date) return toast('กรุณาเลือกวันที่');
  if(!(r.amount>0)) return toast('กรุณาใส่จำนวนเงิน');
  $('btn-inc').disabled=true; busy('กำลังบันทึก…');
  try{
    r.id = nextNo('RV', r.date); r.createdAt=r.updatedAt=now();
    r.files = await storeFiles(r.id, shots.inc, 'evidence', 'หลักฐาน');
    DB.records[r.id]=r; markDirty(); await saveLocal();
    done(); toast('บันทึกแล้ว เลขที่ '+r.id);
    ['i-amount','i-payer','i-desc','i-wht','i-sso','i-pvd','i-note','l-price','l-appr','l-other','l-fee'].forEach(i=>$(i).value='');
    shots.inc=[]; renderShots(); renderIncList(); sync();
  }catch(e){ done(); toast(e.message,4000); }
  $('btn-inc').disabled=false;
}
const incNet = r => r.amount - r.withholding - (r.sso||0) - (r.pvd||0) - (r.land ? (r.land.otherTax||0)+(r.land.fee||0) : 0);

/* ===================== รายการ ===================== */
function fileLinks(r){
  const a=[];
  const link=(f,label)=> f.link ? `<a href="${f.link}" target="_blank">${label}</a>` : f.pending ? `<a href="#" onclick="openLocal('${esc(f.key)}');return false">${label} (ในเครื่อง)</a>` : '';
  if(r.pdf) a.push(link(r.pdf,'ใบสำคัญจ่าย'));
  const groups={receipt:'ใบเสร็จ',slip:'สลิป',evidence:'หลักฐาน'};
  for(const [role,label] of Object.entries(groups)){
    const fs=(r.files||[]).filter(f=>f.role===role);
    fs.forEach((f,i)=>a.push(link(f, label+(fs.length>1?i+1:''))));
  }
  return a.join('');
}
async function openLocal(key){ const b=await idb.get('blobs',key); if(!b) return toast('ไม่พบไฟล์ในเครื่อง'); window.open(URL.createObjectURL(b.blob),'_blank'); }
const isPending = r => (r.files||[]).some(f=>f.pending) || (r.pdf&&r.pdf.pending);

function renderList(){
  const y=+$('l-year').value, m=+$('l-month').value;
  const rows=Object.values(DB.records).filter(r=>r.kind==='exp' && inPeriod(r,y,m)).sort((a,b)=>(b.date+b.id).localeCompare(a.date+a.id));
  const ok=rows.filter(r=>r.status!=='ยกเลิก');
  $('l-count').textContent=ok.length+' รายการ';
  $('l-total').textContent=fmt(ok.reduce((a,b)=>a+b.amount,0));
  $('l-items').innerHTML = rows.length ? rows.map(r=>{
    const [,mm,dd]=r.date.split('-').map(Number), x=r.status==='ยกเลิก';
    return `<div class="item" style="${x?'opacity:.5':''}"><div class="l"><b>${esc(r.description)}</b>
      <span class="hint">${dd} ${TH_M[mm-1]} · ${esc(r.payee||'-')} · ${esc(r.id)}</span><br>
      <span class="tag">${esc(r.category)}</span>${r.purpose==='ธุรกิจ'?'<span class="tag biz">ธุรกิจ</span>':''}${r.ded?'<span class="tag ded">ลดหย่อน</span>':''}${r.docType==='ไม่มีใบเสร็จ'?'<span class="tag no">ไม่มีใบเสร็จ</span>':''}${isPending(r)?'<span class="tag no">รอส่ง Drive</span>':''}${x?'<span class="tag x">ยกเลิก</span>':''}
      <div class="links">${fileLinks(r)}</div></div>
      <div class="r"><b>${fmt(r.amount)}</b><span class="hint">${esc(r.method)}</span><br>
      ${x?'':`<button class="btn ghost" style="font-size:12px;color:var(--red)" onclick="cancelRec('${esc(r.id)}')">ยกเลิก</button>`}</div></div>`;
  }).join('') : '<p class="hint">ยังไม่มีรายการ</p>';
}
function renderIncList(){
  const y=+$('il-year').value, m=+$('il-month').value;
  const rows=Object.values(DB.records).filter(r=>r.kind==='inc' && inPeriod(r,y,m)).sort((a,b)=>(b.date+b.id).localeCompare(a.date+a.id));
  const ok=rows.filter(r=>r.status!=='ยกเลิก' && r.type!=='OTHER');
  $('il-count').textContent=ok.length+' รายการ (ไม่นับรายรับที่ไม่ใช่เงินได้)';
  $('il-total').textContent=fmt(ok.reduce((a,b)=>a+b.amount,0));
  $('il-items').innerHTML = rows.length ? rows.map(r=>{
    const [,mm,dd]=r.date.split('-').map(Number), x=r.status==='ยกเลิก';
    return `<div class="item" style="${x?'opacity:.5':''}"><div class="l"><b>${esc(r.description)}</b>
      <span class="hint">${dd} ${TH_M[mm-1]} · ${esc(r.payer||'-')} · ${esc(r.id)}</span><br>
      <span class="tag">${esc(INC_TYPES[r.type]||r.type)}</span>${r.option==='แยก'?'<span class="tag ded">แยกเสีย</span>':''}${isPending(r)?'<span class="tag no">รอส่ง Drive</span>':''}${x?'<span class="tag x">ยกเลิก</span>':''}
      ${r.withholding?`<span class="hint"> หัก ณ ที่จ่าย ${fmt(r.withholding)}</span>`:''}
      <div class="links">${fileLinks(r)}</div></div>
      <div class="r"><b style="color:var(--ok)">+${fmt(r.amount)}</b><span class="hint">รับสุทธิ ${fmt(incNet(r))}</span><br>
      ${x?'':`<button class="btn ghost" style="font-size:12px;color:var(--red)" onclick="cancelRec('${esc(r.id)}')">ยกเลิก</button>`}</div></div>`;
  }).join('') : '<p class="hint">ยังไม่มีรายการ</p>';
}
async function cancelRec(id){
  const reason=prompt('ยกเลิกเลขที่ '+id+'\n(รายการยังเก็บไว้เป็นประวัติ เลขที่ไม่ขาดช่วง)\nเหตุผล:'); if(reason===null) return;
  const r=DB.records[id]; r.status='ยกเลิก'; r.note=(r.note?r.note+' | ':'')+'ยกเลิก: '+(reason||'-'); r.updatedAt=now();
  markDirty(); await saveLocal(); refreshCurrent(); sync();
}

/* ===================== สรุป ===================== */
function renderSummary(){
  const y=+$('s-year').value;
  const ex=Object.values(DB.records).filter(r=>r.kind==='exp'&&r.status!=='ยกเลิก'&&inPeriod(r,y,0));
  const inc=Object.values(DB.records).filter(r=>r.kind==='inc'&&r.status!=='ยกเลิก'&&r.type!=='OTHER'&&inPeriod(r,y,0));
  const months=new Array(12).fill(0), add=(o,k,v)=>o[k]=(o[k]||0)+v;
  const byCat={},byPurpose={},byMethod={},byDed={},incByType={};
  let total=0,noRec=0,taxInv=0,incTotal=0,incWht=0;
  ex.forEach(r=>{ total+=r.amount; months[+r.date.slice(5,7)-1]+=r.amount; add(byCat,r.category,r.amount); add(byPurpose,r.purpose,r.amount); add(byMethod,r.method,r.amount);
    if(r.ded) add(byDed,(DB.settings.deductions.find(d=>d.code===r.ded)||{}).name||r.ded,r.amount);
    if(r.docType==='ไม่มีใบเสร็จ') noRec++; if(/ใบกำกับ|e-Tax/.test(r.docType)) taxInv+=r.amount; });
  inc.forEach(r=>{ incTotal+=r.amount; incWht+=r.withholding; add(incByType,INC_TYPES[r.type]||r.type,r.amount); });
  const mx=Math.max(...months,1);
  const list=o=>{ const t=Object.values(o).reduce((a,b)=>a+b,0)||1; return Object.entries(o).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(k)}</span><b>${fmt(v)}</b></div><div class="hbar"><i style="width:${v/t*100}%"></i></div></div>`).join('')||'<p class="hint">-</p>'; };
  $('s-body').innerHTML=`
    <div class="card"><small class="hint">รายจ่ายทั้งปี พ.ศ. ${y+543}</small><div class="big">${fmt(total)}</div>
      <div class="kpis" style="margin-top:10px">
        <div class="kpi"><small>จำนวนรายการ</small><b>${ex.length}</b></div>
        <div class="kpi"><small>ธุรกิจ</small><b>${fmt0(byPurpose['ธุรกิจ']||0)}</b></div>
        <div class="kpi"><small>มีใบกำกับภาษี/e-Tax</small><b>${fmt0(taxInv)}</b></div>
        <div class="kpi"><small>ไม่มีใบเสร็จ</small><b style="color:var(--warn)">${noRec} รายการ</b></div></div></div>
    <div class="card"><h2>รายรับ (เงินได้) ทั้งปี</h2><div class="big" style="color:var(--ok)">${fmt(incTotal)}</div>
      <div class="kpis" style="margin-top:8px"><div class="kpi"><small>ภาษีถูกหัก ณ ที่จ่าย</small><b>${fmt0(incWht)}</b></div>
      <div class="kpi"><small>รายรับ − รายจ่าย</small><b style="color:${incTotal-total>=0?'var(--ok)':'var(--red)'}">${fmt0(incTotal-total)}</b></div></div>${list(incByType)}</div>
    <div class="card"><h2>รายจ่ายรายเดือน</h2><div class="bars">${months.map(v=>`<div style="height:${v/mx*100}%" title="${fmt(v)}"></div>`).join('')}</div>
      <div class="bars-l">${TH_M.map(m=>`<span>${m.replace(/\./g,'').slice(0,2)}</span>`).join('')}</div></div>
    <div class="card"><h2>ตามหมวดหมู่</h2>${list(byCat)}</div>
    <div class="card"><h2>ส่วนตัว / ธุรกิจ</h2>${list(byPurpose)}</div>
    <div class="card"><h2>วิธีชำระ</h2>${list(byMethod)}</div>
    <div class="card"><h2>รายการที่ใช้ลดหย่อนได้</h2>${list(byDed)}</div>`;
}

/* ===================== ภาษี ===================== */
let TAX={ auto:{}, business:0, deductions:[], input:null, incomes:[] };
const blankTax=()=>({ optOverride:{}, incomes:[], exp:{'40(5)':{method:'30'},'40(6)':{method:'30'},'40(7)':{method:'60'},'40(8)':{method:'60',useApp:true,extra:0}}, family:{spouse:false,child30:0,child60:0,parents:0,disabled:0}, manual:{} });
function loadTax(){
  const y=+$('t-year').value, auto={}; let business=0;
  Object.values(DB.records).filter(r=>r.status!=='ยกเลิก'&&inPeriod(r,y,0)).forEach(r=>{
    if(r.kind==='exp'){ if(r.ded) auto[r.ded]=(auto[r.ded]||0)+r.amount; if(r.purpose==='ธุรกิจ') business+=r.amount; }
    else { if(r.sso) auto.SSO=(auto.SSO||0)+r.sso; if(r.pvd) auto.PVD=(auto.PVD||0)+r.pvd; }
  });
  // ยอดซื้อกองทุนลดหย่อน (RMF / ThaiESG) จากหน้า "ลงทุน"
  const fb=InvCalc.taxBuys(Object.values(INV().txs), y); TAX.fromInv=fb;
  Object.entries(fb).forEach(([k,v])=>auto[k]=(auto[k]||0)+v);
  TAX.auto=auto; TAX.business=business; TAX.deductions=DB.settings.deductions;
  TAX.incomes=Object.values(DB.records).filter(r=>r.kind==='inc'&&r.status!=='ยกเลิก'&&inPeriod(r,y,0));
  const saved=DB.tax[y]; TAX.input=Object.assign(blankTax(), saved||{}); delete TAX.input.updatedAt;
  renderTaxForm(); calc();
}
function renderTaxForm(){
  const inp=TAX.input, types=TaxCalc.INCOME_TYPES;
  $('t-incomes').innerHTML = inp.incomes.map((x,i)=>`<div class="inc-row">
    <div class="row"><select onchange="TAX.input.incomes[${i}].type=this.value;renderTaxForm();calc()">${Object.entries(types).map(([k,v])=>`<option value="${k}" ${k===x.type?'selected':''}>${k} ${v}</option>`).join('')}</select>
    <button class="btn red" style="flex:0 0 auto" onclick="TAX.input.incomes.splice(${i},1);renderTaxForm();calc()">ลบ</button></div>
    <input placeholder="รายละเอียด" value="${esc(x.desc)}" oninput="TAX.input.incomes[${i}].desc=this.value" style="margin-top:6px">
    <div class="row"><div><label>จำนวนเงินทั้งปี</label><input inputmode="decimal" value="${x.amount||''}" oninput="TAX.input.incomes[${i}].amount=+this.value||0;calc()"></div>
    <div><label>ภาษีถูกหัก ณ ที่จ่าย</label><input inputmode="decimal" value="${x.withholding||''}" oninput="TAX.input.incomes[${i}].withholding=+this.value||0;calc()"></div></div></div>`).join('');
  const appInc=TAX.incomes.filter(x=>x.type!=='OTHER');
  if(appInc.length) $('t-incomes').innerHTML = '<p class="hint" style="margin-top:0">จากหน้ารายรับ (แก้/ยกเลิกที่หน้ารายรับ)</p>' + appInc.map(x=>{
      const opt=TaxCalc.incomeOption(x, inp.optOverride), canOpt=x.type==='LAND'||x.type==='40(4)';
      return `<div class="item"><div class="l"><b>${esc(x.description)}</b><span class="hint">${esc(x.date)} · ${esc(x.type==='LAND'?'ขายอสังหาฯ (40(8))':x.type)}${x.withholding?' · หัก ณ ที่จ่าย '+fmt(x.withholding):''}${x.type==='LAND'&&x.land?' · '+(x.land.acquired==='มรดก/ให้'?'มรดก/ให้':'ถือครอง '+x.land.years+' ปี'):''}</span>
        ${canOpt?`<select style="margin-top:6px;padding:7px" onchange="TAX.input.optOverride['${esc(x.id)}']=this.value;renderTaxForm();calc()"><option value="แยก" ${opt==='แยก'?'selected':''}>แยกเสีย (ไม่นำมารวม)</option><option value="รวม" ${opt==='รวม'?'selected':''}>นำมารวมคำนวณ</option></select>`:''}</div>
        <div class="r"><b>${fmt(x.amount)}</b></div></div>`; }).join('') + '<p class="hint" style="margin-top:12px">รายได้อื่นที่ไม่ได้บันทึกในหน้ารายรับ:</p>' + $('t-incomes').innerHTML;
  const has=t=>inp.incomes.some(x=>x.type===t) || appInc.some(x=>x.type===t && TaxCalc.incomeOption(x,inp.optOverride)==='รวม');
  const e=inp.exp; let h='';
  const sel=(t,opts)=>`<select onchange="TAX.input.exp['${t}'].method=this.value;renderTaxForm();calc()">${opts.map(([v,l])=>`<option value="${v}" ${e[t].method===v?'selected':''}>${l}</option>`).join('')}</select>`;
  const act=t=>e[t].method==='actual'?`<input inputmode="decimal" placeholder="ค่าใช้จ่ายจริง" value="${e[t].actual||''}" oninput="TAX.input.exp['${t}'].actual=+this.value||0;calc()" style="margin-top:6px">`:'';
  if(has('40(5)')) h+=`<label>หักค่าใช้จ่าย 40(5) ค่าเช่า</label>${sel('40(5)',[['30','เหมา 30%'],['actual','ตามจริง']])}${act('40(5)')}`;
  if(has('40(6)')) h+=`<label>หักค่าใช้จ่าย 40(6) วิชาชีพอิสระ</label>${sel('40(6)',[['30','เหมา 30%'],['60','เหมา 60% (ประกอบโรคศิลปะ)'],['actual','ตามจริง']])}${act('40(6)')}`;
  if(has('40(7)')) h+=`<label>หักค่าใช้จ่าย 40(7) รับเหมา</label>${sel('40(7)',[['60','เหมา 60%'],['actual','ตามจริง']])}${act('40(7)')}`;
  if(has('40(8)')) h+=`<label>หักค่าใช้จ่าย 40(8) ธุรกิจ/การค้า</label>${sel('40(8)',[['60','เหมา 60%'],['40','เหมา 40%'],['actual','ตามจริง (ใช้รายจ่ายธุรกิจในแอป)']])}
    ${e['40(8)'].method==='actual'?`<p class="hint">รายจ่าย "ธุรกิจ" ที่บันทึกปีนี้: <b>${fmt(TAX.business)}</b> บาท</p><label>ค่าใช้จ่ายธุรกิจเพิ่มเติม</label><input inputmode="decimal" value="${e['40(8)'].extra||''}" oninput="TAX.input.exp['40(8)'].extra=+this.value||0;calc()">`:''}`;
  $('t-expmethod').innerHTML=h;
  const f=inp.family; $('t-spouse').checked=!!f.spouse; ['child30','child60','parents','disabled'].forEach(k=>$('t-'+k).value=f[k]||0);
  $('t-ded').innerHTML='<tr><th>รายการ</th><th class="n">จากแอป</th><th class="n">เพิ่มเอง</th></tr>'+TAX.deductions.map(d=>`<tr><td>${esc(d.name)}<br><span class="hint">${d.cap!=null&&d.cap>0?'ไม่เกิน '+fmt0(d.cap):''}${d.pct!=null?' · '+Math.round(d.pct*100)+'% ของเงินได้':''}${d.cap===0?'ปีนี้ไม่มีมาตรการ (แก้ได้ในตั้งค่า)':''}</span></td>
    <td class="n">${fmt0(TAX.auto[d.code]||0)}${TAX.fromInv&&TAX.fromInv[d.code]?'<br><span class="hint">รวมกองทุน '+fmt0(TAX.fromInv[d.code])+'</span>':''}</td><td class="n" style="width:110px"><input inputmode="decimal" style="padding:7px;text-align:right" value="${inp.manual[d.code]||''}" oninput="TAX.input.manual['${d.code}']=+this.value||0;calc()"></td></tr>`).join('');
}
function addIncome(){ TAX.input.incomes.push({type:'40(1)',desc:'',amount:0,withholding:0}); renderTaxForm(); calc(); }
function calc(){
  const r=TaxCalc.compute(TAX.input,TAX.deductions,TAX.auto,TAX.business,TAX.incomes), pay=r.payable;
  $('t-result').innerHTML=`<small>${pay>=0?'ภาษีที่ต้องชำระเพิ่ม (ประมาณการ)':'ได้รับคืนภาษี (ประมาณการ)'}</small><div class="big" style="font-size:34px">${fmt(Math.abs(pay))} ฿</div>
    <small>ภาษีทั้งปี ${fmt(r.tax)} − ถูกหัก ณ ที่จ่าย ${fmt(r.wht)} · อัตราภาษีจริง ${r.effectiveRate}% · ขั้นสูงสุด ${Math.round(r.marginalRate*100)}%</small>`;
  const rows=[], tr=(a,b,cls='')=>rows.push(`<tr class="${cls}"><td>${a}</td><td class="n">${b}</td></tr>`);
  Object.entries(r.inc).forEach(([k,v])=>tr('เงินได้ '+k,fmt(v)));
  tr('<b>รวมเงินได้พึงประเมิน</b>','<b>'+fmt(r.totalIncome)+'</b>');
  Object.entries(r.expense).filter(([k,v])=>v).forEach(([k,v])=>tr('หักค่าใช้จ่าย '+k,'−'+fmt(v)));
  tr('<b>เงินได้หลังหักค่าใช้จ่าย</b>','<b>'+fmt(r.afterExpense)+'</b>');
  r.allow.forEach(a=>tr('ลดหย่อน '+esc(a.name),'−'+fmt(a.amount)));
  r.items.forEach(i=>tr('ลดหย่อน '+esc(i.name)+(i.allowed<i.claimed?` <span class="hint">(จ่าย ${fmt0(i.claimed)} ใช้ได้ตามเพดาน)</span>`:''),'−'+fmt(i.allowed)));
  if(r.donate.edu.allowed) tr('บริจาคการศึกษา ฯลฯ (2 เท่า, ≤10%)','−'+fmt(r.donate.edu.allowed));
  if(r.donate.general.allowed) tr('บริจาคทั่วไป (≤10%)','−'+fmt(r.donate.general.allowed));
  tr('เงินได้สุทธิ',fmt(r.net),'tot');
  r.progressive.steps.forEach(s=>tr(`<span class="hint">${fmt0(s.from)}–${fmt0(s.to)} × ${Math.round(s.rate*100)}%</span>`,'<span class="hint">'+fmt(s.tax)+'</span>'));
  tr('ภาษีแบบขั้นบันได',fmt(r.progressive.tax));
  if(r.otherIncome>=120000) tr(`วิธีที่ 2: เงินได้นอก 40(1) ${fmt0(r.otherIncome)} × 0.5%`, fmt(r.minTax)+(r.minTax<=5000?' <span class="hint">(≤5,000 ได้รับยกเว้น)</span>':''));
  tr('ภาษีที่ใช้ ('+r.method+')',fmt(r.tax),'tot');
  let sep='';
  if(r.separate.length) sep='<h2 style="margin-top:16px">เงินได้ที่เลือกแยกเสีย (ไม่นำมารวม)</h2><table>'+r.separate.map(x=>`<tr><td>${esc(x.desc)}<br><span class="hint">ภาษีที่ชำระแล้ว ${fmt(x.wht)} (ถือเป็นที่สุด)</span></td><td class="n">${fmt(x.amount)}</td></tr>`).join('')+`<tr class="tot"><td>รวม · ภาษีที่ชำระแล้ว ${fmt(r.sepTax)}</td><td class="n">${fmt(r.sepTotal)}</td></tr></table><p class="hint">ไม่ต้องกรอกใน ภ.ง.ด.90 และไม่นำภาษีส่วนนี้ไปขอคืน</p>`;
  $('t-detail').innerHTML='<h2>รายละเอียดการคำนวณ</h2><table>'+rows.join('')+'</table>'+sep;
}
async function saveTax(){ DB.tax[+$('t-year').value]=Object.assign({},TAX.input,{updatedAt:now()}); markDirty(); await saveLocal(); toast('บันทึกข้อมูลภาษีแล้ว'); sync(); }

/* ===================== ตั้งค่า ===================== */
function renderSettings(){
  const s=DB.settings;
  $('c-email').textContent=AUTH.email||'-';
  $('c-owner').value=s.owner||''; $('c-address').value=s.address||''; $('c-accounts').value=s.accounts.join(', ');
  $('c-cats').innerHTML=s.categories.map((c,i)=>`<div class="row" style="margin-bottom:6px;align-items:center">
    <input value="${esc(c.name)}" onchange="DB.settings.categories[${i}].name=this.value.trim()" style="flex:2">
    <select onchange="DB.settings.categories[${i}].purpose=this.value" style="flex:1"><option ${c.purpose==='ส่วนตัว'?'selected':''}>ส่วนตัว</option><option ${c.purpose==='ธุรกิจ'?'selected':''}>ธุรกิจ</option></select>
    <select onchange="DB.settings.categories[${i}].ded=this.value" style="flex:1.3"><option value="">ไม่ลดหย่อน</option>${s.deductions.map(d=>`<option value="${d.code}" ${c.ded===d.code?'selected':''}>${esc(d.name)}</option>`).join('')}</select>
    <button class="btn red" style="flex:0 0 auto;padding:10px" onclick="DB.settings.categories.splice(${i},1);renderSettings()">×</button></div>`).join('');
  $('c-deds').innerHTML='<tr><th>รายการ</th><th class="n">เพดาน (บาท)</th><th class="n">% เงินได้</th></tr>'+s.deductions.map((d,i)=>`<tr><td>${esc(d.name)}</td>
    <td class="n"><input inputmode="decimal" style="padding:6px;text-align:right;width:100px" value="${d.cap==null?'':d.cap}" onchange="DB.settings.deductions[${i}].cap=this.value===''?null:+this.value"></td>
    <td class="n"><input inputmode="decimal" style="padding:6px;text-align:right;width:60px" value="${d.pct==null?'':Math.round(d.pct*100)}" onchange="DB.settings.deductions[${i}].pct=this.value===''?null:+this.value/100"></td></tr>`).join('');
  const root=DB.folders['/'];
  $('c-folder').innerHTML = root ? `<a class="btn sec" href="https://drive.google.com/drive/folders/${root}" target="_blank">📁 เปิดโฟลเดอร์ใน Google Drive</a>` : '<span class="hint">จะสร้างโฟลเดอร์ใน Drive หลังซิงก์ครั้งแรก</span>';
  $('c-last').textContent = DB.lastSync ? 'ซิงก์ล่าสุด '+new Date(DB.lastSync).toLocaleString('th-TH') : 'ยังไม่เคยซิงก์';
}
async function saveSettings(){
  const s=DB.settings;
  s.owner=$('c-owner').value.trim(); s.address=$('c-address').value.trim();
  s.accounts=$('c-accounts').value.split(',').map(x=>x.trim()).filter(Boolean); if(!s.accounts.length) s.accounts=['เงินสดในมือ'];
  s.categories=s.categories.filter(c=>c.name); s.updatedAt=now();
  markDirty(); await saveLocal(); fillLists(); toast('บันทึกการตั้งค่าแล้ว'); sync();
}
function addCategory(){ DB.settings.categories.push({name:'หมวดใหม่',purpose:'ส่วนตัว',ded:''}); renderSettings(); }

function csvOf(kind, y){
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const recs=Object.values(DB.records).filter(r=>r.kind===kind&&inPeriod(r,y,0)).sort((a,b)=>(a.date+a.id).localeCompare(b.date+b.id));
  let head,rows;
  if(kind==='exp'){ head=['เลขที่','วันที่','ผู้รับเงิน','รายการ','หมวดหมู่','ประเภทการใช้','รหัสลดหย่อน','จำนวนเงิน','VAT','วิธีชำระ','จากบัญชี','ประเภทเอกสาร','สถานะ','หมายเหตุ','ใบสำคัญจ่าย','ใบเสร็จ','สลิป'];
    rows=recs.map(r=>[r.id,r.date,r.payee,r.description,r.category,r.purpose,r.ded,r.amount,r.vat,r.method,r.account,r.docType,r.status,r.note,r.pdf&&r.pdf.link,(r.files||[]).filter(f=>f.role==='receipt').map(f=>f.link).join(' '),(r.files||[]).filter(f=>f.role==='slip').map(f=>f.link).join(' ')]); }
  else { head=['เลขที่','วันที่','ประเภทเงินได้','ผู้จ่ายเงิน','รายการ','จำนวนเงิน','ภาษีหัก ณ ที่จ่าย','ประกันสังคม','กองทุนสำรองฯ','รับสุทธิ','รับเข้าบัญชี','ทางเลือกภาษี','สถานะ','หมายเหตุ','หลักฐาน'];
    rows=recs.map(r=>[r.id,r.date,INC_TYPES[r.type]||r.type,r.payer,r.description,r.amount,r.withholding,r.sso,r.pvd,incNet(r),r.account,r.option,r.status,r.note,(r.files||[]).map(f=>f.link).join(' ')]); }
  return '﻿'+[head,...rows].map(r=>r.map(q).join(',')).join('\r\n');
}
function downloadCsv(kind){
  const y=+$('c-year').value; const blob=new Blob([csvOf(kind,y)],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`${kind==='exp'?'รายจ่าย':'รายรับ'}_${y+543}.csv`; a.click();
}
async function exportSheet(){
  const y=+$('c-year').value;
  try{
    busy('กำลังสร้าง Google Sheet…'); const root=await rootFolder();
    const stamp=new Date().toLocaleDateString('th-TH');
    const a=await dUpload(new Blob([csvOf('exp',y)],{type:'text/csv'}),`รายจ่าย ${y+543} (${stamp})`,root,'text/csv','application/vnd.google-apps.spreadsheet');
    const b=await dUpload(new Blob([csvOf('inc',y)],{type:'text/csv'}),`รายรับ ${y+543} (${stamp})`,root,'text/csv','application/vnd.google-apps.spreadsheet');
    done(`<div style="font-size:40px">📊</div><p>สร้าง Google Sheet ใน Drive แล้ว</p><p><a class="btn sec" href="${a.webViewLink}" target="_blank">เปิดรายจ่าย</a> <a class="btn sec" href="${b.webViewLink}" target="_blank">เปิดรายรับ</a></p><button class="btn" onclick="done()">ปิด</button>`);
  }catch(e){ done(); toast(e.message==='AUTH'?'กรุณาเข้าสู่ระบบใหม่':e.message,4000); if(e.message==='AUTH') maybeReauth(); }
}
async function signOut(){
  const p = Object.values(DB.records).filter(isPending).length;
  if(!confirm((p?`⚠️ มี ${p} รายการที่ยังไม่ได้ส่งไป Drive จะหายไปถ้าออกตอนนี้\n\n`:'')+'ออกจากระบบและลบข้อมูลในเครื่องนี้?\n(ข้อมูลที่ซิงก์แล้วยังอยู่ใน Google Drive ของคุณ)')) return;
  const t=AUTH.tok;
  if(t) try{ fetch('https://oauth2.googleapis.com/revoke?token='+encodeURIComponent(t.access_token),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'}}); }catch(e){}
  AUTH.tok=null; ['es_email','es_name','es_state','es_payees','es_pin'].forEach(k=>localStorage.removeItem(k));
  await idb.clear(); location.reload();
}

/* ===================== เริ่มต้น ===================== */
async function afterLogin(){
  // ดึงอีเมลของผู้ใช้; ถ้าเปลี่ยนบัญชีให้ล้างข้อมูลในเครื่องของบัญชีเดิม
  const u = await (await gfetch('https://www.googleapis.com/oauth2/v3/userinfo')).json();
  if(AUTH.email && AUTH.email!==u.email){ await idb.clear(); DB=newDB(); }
  localStorage.setItem('es_email', u.email); localStorage.setItem('es_name', u.name||'');
}
async function start(){
  ['l-year','il-year','s-year','t-year','c-year'].forEach(yearOptions); monthOptions('l-month'); monthOptions('il-month');
  $('i-type').innerHTML=Object.entries(INC_TYPES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  purposeSeg=seg('seg-purpose'); methodSeg=seg('seg-method',updateMethod); optSeg=seg('seg-opt',updateIncType);
  document.querySelectorAll('#nav button').forEach(b=>b.onclick=()=>go(b.dataset.p));
  $('f-category').onchange=onCategory; $('f-doctype').onchange=onDocType;
  $('i-type').onchange=()=>{ optSeg.set('แยก'); updateIncType(); };
  $('l-appr').oninput=()=>{ $('i-amount').value=$('l-appr').value; };
  $('file-cam').onchange=onFiles; $('file-gal').onchange=onFiles;
  $('l-month').onchange=$('l-year').onchange=renderList; $('il-month').onchange=$('il-year').onchange=renderIncList;
  $('s-year').onchange=renderSummary; $('t-year').onchange=loadTax;
  ['t-spouse','t-child30','t-child60','t-parents','t-disabled'].forEach(id=>$(id).addEventListener('input',()=>{ const f=TAX.input.family; f.spouse=$('t-spouse').checked; ['child30','child60','parents','disabled'].forEach(k=>f[k]=+$('t-'+k).value||0); calc(); }));
  $('f-date').value=today(); $('i-date').value=today();
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
  try{ if(navigator.storage&&navigator.storage.persist) navigator.storage.persist(); }catch(e){}

  const red = readAuthRedirect();
  if(red && red.error) toast('เข้าสู่ระบบไม่สำเร็จ: '+red.error, 5000);
  if(red && red.ok){ try{ await afterLogin(); }catch(e){ toast('อ่านข้อมูลบัญชีไม่ได้: '+e.message,5000); } }

  const saved = await idb.get('kv','db'); if(saved && AUTH.email) DB=Object.assign(newDB(), saved);

  if(!AUTH.email){ $('login').style.display='flex'; return; }
  $('login').style.display='none';
  pinInit();
  fillLists(); onDocType(); updateIncType(); renderShots(); updSync();
  if(!maybeReauth()) sync();
}
window.addEventListener('DOMContentLoaded', start);
