/* ล็อกแอปด้วย PIN (ชั้นที่ 2 ต่อจากการเข้าสู่ระบบ Google)
 * - เก็บเฉพาะค่า hash (PBKDF2-SHA256 + salt) ในเครื่องนี้ ไม่ส่งไปที่ไหน
 * - ล็อกทุกครั้งที่เปิดแอป และเมื่อสลับออกไปนานกว่าเวลาที่ตั้งไว้
 * - ใส่ผิดหลายครั้ง → ต้องรอ · ผิดครบ 10 ครั้ง → ออกจากระบบและล้างข้อมูลในเครื่อง (ข้อมูลใน Drive ยังอยู่)
 */
'use strict';
const PIN = {
  get cfg(){ try{ return JSON.parse(localStorage.getItem('es_pin')||'null'); }catch(e){ return null; } },
  set cfg(v){ v ? localStorage.setItem('es_pin', JSON.stringify(v)) : localStorage.removeItem('es_pin'); },
  locked:false, entry:'', hiddenAt:0, mode:'unlock', first:'',
  async hash(pin, saltB64){
    const salt = Uint8Array.from(atob(saltB64), c=>c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name:'PBKDF2', salt, iterations:150000, hash:'SHA-256' }, key, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
};
function pinEnabled(){ return !!(PIN.cfg && PIN.cfg.hash); }
function pinShow(mode){
  PIN.mode=mode; PIN.entry=''; PIN.locked = mode==='unlock';
  $('pin').style.display='flex'; document.body.classList.add('pin-on');
  $('pin-cancel').classList.toggle('hidden', mode==='unlock');
  $('pin-title').textContent = mode==='unlock' ? 'ใส่ PIN เพื่อเปิดแอป' : mode==='set1' ? 'ตั้ง PIN ใหม่ (6 หลัก)' : 'ใส่ PIN อีกครั้งเพื่อยืนยัน';
  $('pin-msg').textContent=''; pinDots(); pinWaitCheck();
}
function pinHide(){ PIN.locked=false; $('pin').style.display='none'; document.body.classList.remove('pin-on'); }
function pinDots(){ $('pin-dots').innerHTML=[0,1,2,3,4,5].map(i=>`<i class="${i<PIN.entry.length?'on':''}"></i>`).join(''); }
function pinWaitCheck(){
  const c=PIN.cfg, left = c && c.until ? c.until - Date.now() : 0;
  const pad=$('pin-pad'); pad.style.opacity = left>0 ? .35 : 1; pad.style.pointerEvents = left>0 ? 'none' : '';
  if(left>0){ $('pin-msg').textContent=`ใส่ผิดหลายครั้ง รอ ${Math.ceil(left/1000)} วินาที`; clearTimeout(PIN._t); PIN._t=setTimeout(pinWaitCheck,1000); }
  else if(/รอ/.test($('pin-msg').textContent)) $('pin-msg').textContent='';
}
function pinKey(k){
  if(k==='del'){ PIN.entry=PIN.entry.slice(0,-1); pinDots(); return; }
  if(PIN.entry.length>=6) return;
  PIN.entry+=k; pinDots();
  if(PIN.entry.length===6) setTimeout(pinSubmit,120);
}
async function pinSubmit(){
  const e=PIN.entry; PIN.entry='';
  if(PIN.mode==='set1'){ PIN.first=e; pinShow('set2'); return; }
  if(PIN.mode==='set2'){
    if(e!==PIN.first){ pinShow('set1'); $('pin-msg').textContent='PIN ไม่ตรงกัน ลองใหม่'; return; }
    const salt=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const old=PIN.cfg||{};
    PIN.cfg={ salt, hash:await PIN.hash(e,salt), fails:0, until:0, after: old.after!=null?old.after:60 };
    pinHide(); toast('ตั้ง PIN แล้ว'); renderPinSettings(); return;
  }
  const c=PIN.cfg;
  if(await PIN.hash(e,c.salt)===c.hash){ c.fails=0; c.until=0; PIN.cfg=c; pinHide(); return; }
  c.fails=(c.fails||0)+1;
  if(c.fails>=10){ PIN.cfg=null; await pinWipe(); return; }
  if(c.fails>=5) c.until=Date.now()+30000*(c.fails-4);
  PIN.cfg=c; pinDots(); $('pin-msg').textContent=`PIN ไม่ถูกต้อง (เหลือ ${10-c.fails} ครั้งก่อนล้างข้อมูลในเครื่อง)`;
  $('pin-dots').animate([{transform:'translateX(-8px)'},{transform:'translateX(8px)'},{transform:'none'}],{duration:240});
  pinWaitCheck();
}
async function pinWipe(){
  // ล้างข้อมูลในเครื่องนี้ทั้งหมด ข้อมูลที่ซิงก์แล้วยังอยู่ใน Google Drive
  ['es_tok','es_email','es_name','es_state','es_payees','es_pin'].forEach(k=>localStorage.removeItem(k));
  try{ await idb.clear(); }catch(e){}
  location.reload();
}
function pinForgot(){
  if(!confirm('ลืม PIN?\n\nแอปจะออกจากระบบและล้างข้อมูลในเครื่องนี้ แล้วให้เข้าสู่ระบบด้วย Google ใหม่ ข้อมูลที่ซิงก์แล้วยังอยู่ใน Drive ครบ\n(รายการที่ยังไม่ได้ส่งขึ้น Drive จะหาย)')) return;
  pinWipe();
}
function renderPinSettings(){
  const on=pinEnabled(), c=PIN.cfg||{};
  $('c-pin').innerHTML = on ? `<p>🔒 เปิดใช้ PIN แล้ว</p>
      <label>ล็อกอัตโนมัติเมื่อสลับออกจากแอปนานกว่า</label>
      <select onchange="const c=PIN.cfg;c.after=+this.value;PIN.cfg=c">${[[0,'ทันที'],[60,'1 นาที'],[300,'5 นาที'],[900,'15 นาที']].map(([v,l])=>`<option value="${v}" ${c.after===v?'selected':''}>${l}</option>`).join('')}</select>
      <div class="row" style="margin-top:10px"><button class="btn sec" onclick="pinShow('set1')">เปลี่ยน PIN</button><button class="btn red" onclick="if(confirm('ปิดการใช้ PIN?')){PIN.cfg=null;renderPinSettings()}">ปิด PIN</button></div>`
    : `<p class="hint">ตั้ง PIN 6 หลัก เพื่อให้ต้องใส่ทุกครั้งที่เปิดแอป แม้คนอื่นหยิบโทรศัพท์ที่ปลดล็อกไว้ก็เปิดดูไม่ได้</p><button class="btn" onclick="pinShow('set1')">ตั้ง PIN</button>`;
}
function pinInit(){
  $('pin-pad').innerHTML=['1','2','3','4','5','6','7','8','9','','0','del'].map(k=>k?`<button onclick="pinKey('${k}')">${k==='del'?'⌫':k}</button>`:'<span></span>').join('');
  document.addEventListener('keydown',e=>{ if($('pin').style.display!=='flex') return; if(/^\d$/.test(e.key)) pinKey(e.key); if(e.key==='Backspace') pinKey('del'); });
  document.addEventListener('visibilitychange',()=>{
    if(!pinEnabled()) return;
    if(document.visibilityState==='hidden'){ PIN.hiddenAt=Date.now(); document.body.classList.add('pin-blur'); }
    else { document.body.classList.remove('pin-blur'); if(!PIN.locked && PIN.hiddenAt && Date.now()-PIN.hiddenAt >= (PIN.cfg.after||0)*1000) pinShow('unlock'); }
  });
  if(pinEnabled()) pinShow('unlock');
}
