/* ส่วน "ลงทุน" — พอร์ตหุ้น + กองทุนรวม
 * ข้อมูลเก็บใน DB.inv (ซิงก์ไป app-data.json ใน Drive ของผู้ใช้พร้อมข้อมูลส่วนอื่น)
 * ใช้ตัวช่วยจาก app.js: $, esc, fmt, num, now, today, toast, markDirty, saveLocal, sync, DB
 */
'use strict';
const INV_TYPES = {
  DEPOSIT:{th:'ฝากเงินเข้า',ic:'⬇️'}, WITHDRAW:{th:'ถอนเงินออก',ic:'⬆️'}, TRANSFER:{th:'โอนระหว่างบัญชี',ic:'🔁'},
  BUY:{th:'ซื้อ',ic:'🛒'}, SELL:{th:'ขาย',ic:'💰'}, DIVIDEND:{th:'ปันผล',ic:'🎁'}, FEE:{th:'ค่าใช้จ่ายอื่น',ic:'🧾'}
};
const ACC_KIND = { BANK:'ธนาคาร/เงินสด', STOCK:'พอร์ตหุ้น', FUND:'บัญชีกองทุน' };
const VAT = 0.07;
const nq = v => (Number(v)||0).toLocaleString('th-TH',{maximumFractionDigits:4});
const sgn = v => (v>0.004?'+':'')+fmt(v);
const curA = id => invAcc(id).currency || 'THB';
const mf = (v,c) => c==='USD' ? (v<0?'-$':'$')+fmt(Math.abs(v)) : fmt(v);
const msg = (v,c) => (v>0.004?'+':'')+mf(v,c);
const pcls = v => v>0.004?'color:var(--ok)':v<-0.004?'color:var(--red)':'';
const shortDate = ymd => { if(!ymd) return ''; const [y,m,d]=ymd.split('-').map(Number); return `${d} ${TH_M[m-1]} ${String(y+543).slice(-2)}`; };

function INV(){
  if(!DB.inv) DB.inv = { accounts:{}, txs:{}, prices:{} };
  const I = DB.inv;
  if(!Object.keys(I.accounts).length){
    // id คงที่ เพื่อไม่ให้เกิดบัญชีซ้ำเมื่อใช้หลายเครื่อง · updatedAt=1 ให้ข้อมูลใน Drive ทับได้เสมอ
    [['BANK1','บัญชีธนาคาร (เงินลงทุน)','BANK',0,0],['STOCK1','พอร์ตหุ้น','STOCK',0.157,50],['FUND1','บัญชีกองทุนรวม','FUND',0,0]]
      .forEach(([id,name,kind,commission,minFee])=>I.accounts[id]={id,name,kind,commission,minFee,active:true,updatedAt:1});
  }
  return I;
}
function mergeInv(remote){
  if(!remote) return;
  const I = INV();
  if(remote.opt && (!I.opt || (remote.opt.updatedAt||0) > (I.opt.updatedAt||0))) I.opt = remote.opt;
  for(const key of ['accounts','txs','prices']){
    for(const [id,rv] of Object.entries(remote[key]||{})){
      const lv = I[key][id];
      if(!lv || (rv.updatedAt||0) > (lv.updatedAt||0)) I[key][id] = rv;
    }
  }
}
/* ---------- เชื่อมกับหน้ารายรับ / รายจ่าย ----------
 * บัญชีใน ตั้งค่า → "บัญชี/กระเป๋าเงินที่ใช้" = บัญชีธนาคาร/เงินสดในส่วนลงทุน (id = 'BK:'+ชื่อ)
 * รายรับ (ยอดรับสุทธิ) = เงินเข้าบัญชีนั้น · รายจ่าย = เงินออกจากบัญชีนั้น · รายการที่ยกเลิกไม่นับ
 */
const BK = name => 'BK:'+name;
const linkOn = () => !(INV().opt && INV().opt.linkApp===false);
function linkedNames(){
  const s=new Set(DB.settings.accounts||[]);
  if(linkOn()) Object.values(DB.records).forEach(r=>{ if((r.kind==='inc'||r.kind==='exp') && r.account) s.add(r.account); });
  return [...s];
}
function appFlows(){
  if(!linkOn()) return [];
  return Object.values(DB.records).filter(r=>(r.kind==='inc'||r.kind==='exp') && r.status!=='ยกเลิก' && r.account).map(r=>({
    id:'APP:'+r.id, src:r.id, fromApp:r.kind, type:r.kind==='inc'?'DEPOSIT':'WITHDRAW', date:r.date, account:BK(r.account),
    amount: Math.round((r.kind==='inc'?incNet(r):r.amount)*100)/100, note:r.description||'', createdAt:r.createdAt||0 }));
}
let _accCache=null;
function invAccounts(){
  if(_accCache) return _accCache;
  const I=INV(), cfg=DB.settings.accounts||[];
  const linked = linkedNames().map(n=>({ id:BK(n), name:n, kind:'BANK', linked:true, active:cfg.includes(n) }));
  const own = Object.values(I.accounts).filter(a=>{
    // ซ่อนบัญชีธนาคารตัวอย่างที่สร้างอัตโนมัติ ถ้ายังไม่เคยใช้ (ใช้บัญชีจากหน้าตั้งค่าแทน)
    if(a.id==='BANK1' && a.updatedAt===1 && linked.length) return Object.values(I.txs).some(t=>!t.deleted&&(t.account==='BANK1'||t.toAccount==='BANK1'||t.cashAccount==='BANK1'));
    return true;
  });
  return _accCache = linked.concat(own).sort((a,b)=>'BANKSTOCKFUND'.indexOf(a.kind)-'BANKSTOCKFUND'.indexOf(b.kind) || (b.linked?1:0)-(a.linked?1:0));
}
function invAcc(id){ return invAccounts().find(a=>a.id===id) || INV().accounts[id] || { id, name:String(id).replace(/^BK:/,'')||'(ไม่พบบัญชี)', kind:'BANK' }; }
function defaultBank(){
  const banks=invAccounts().filter(a=>a.kind==='BANK'&&a.active);
  return banks.find(a=>!/สด/.test(a.name)) || banks[0];
}
function invRun(extra){
  _accCache=null; const I=INV(); const txs=Object.values(I.txs).concat(appFlows());
  if(extra) { const i=txs.findIndex(t=>t.id===extra.id); if(i>=0) txs[i]=extra; else txs.push(extra); }
  return InvCalc.compute(invAccounts(), txs, I.prices, today());
}

/* ===================== หน้าหลักของส่วนลงทุน ===================== */
let INVR=null, invView='ov', invType='BUY', invFeeManual=false, invEditId='', invSeg=null;
function renderInv(){
  INVR = invRun();
  if(!invSeg) invSeg = seg('inv-seg', v=>{ invView=v; renderInv(); });
  invSeg.set(invView);
  ['ov','add','hold','tx','acc'].forEach(v=>$('inv-'+v).classList.toggle('hidden', v!==invView));
  if(invView==='ov') renderInvOverview();
  if(invView==='add') renderInvForm();
  if(invView==='hold') renderInvHold();
  if(invView==='tx') renderInvTx();
  if(invView==='acc') renderInvAcc();
  if(INVR.errors.length) toast('พบปัญหาข้อมูล: '+INVR.errors[0], 5000);
}
function invGo(v){ invView=v; renderInv(); window.scrollTo(0,0); }

function renderInvOverview(){
  const T=INVR.totals;
  const kpi=(l,v,st='')=>`<div class="kpi"><small>${l}</small><b style="${st}">${v}</b></div>`;
  const accRows = INVR.accounts.filter(a=>a.total||a.deposit||a.tin||a.holdings.length||invAcc(a.id).active).map(a=>`
    <div class="item"><div class="l"><b>${esc(a.name)}</b><span class="hint">${ACC_KIND[a.kind]||''}${a.currency==='USD'?' · USD':''} · เงินสด ${mf(a.cash,a.currency)}${a.holdings.length?' · หลักทรัพย์ '+mf(a.marketValue,a.currency):''}</span>
      ${a.cash<-0.004?'<span class="tag x">เงินสดติดลบ ตรวจรายการ</span>':''}</div>
      <div class="r"><b>${mf(a.total,a.currency)}</b>${a.currency==='USD'?`<span class="hint">≈ ${fmt(a.totalTHB)} ฿</span>`:''}${a.holdings.length?`<span class="hint" style="${pcls(a.unrealized)}">${msg(a.unrealized,a.currency)}</span>`:''}</div></div>`).join('');
  const mix = T.totalValue>0 ? [['เงินสด',T.cash,'#94a3b8'],['หุ้นไทย',T.stockTH,'#0f766e'],['หุ้นสหรัฐ',T.stockUS,'#2563eb'],['กองทุน',T.fundValue,'#14b8a6']].filter(x=>x[1]>0) : [];
  $('inv-ov').innerHTML = `
    <div class="card result"><small>${linkOn()?'ทรัพย์สินรวม (เงินในบัญชี + หุ้น + กองทุน)':'มูลค่ารวม (เงินสด + หุ้น + กองทุน)'}</small><div class="big" style="font-size:32px">${fmt(T.totalValue)} ฿</div>
      <small>กำไร/ขาดทุนจากการลงทุน <b>${sgn(T.pl)} ฿</b>${linkOn()?'':` (${sgn(T.plPct)}%) จากเงินลงทุนสุทธิ ${fmt(T.netInvested)}`}${T.hasUSD?' · รวมผลจากอัตราแลกเปลี่ยน':''}</small></div>
    ${T.hasUSD?`<div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px" onclick="invAskPrice('USDTHB')"><span>💱 อัตราแลกเปลี่ยนที่ใช้คำนวณ</span><b>${T.usd?nq(T.usd)+' ฿/USD':'<span style="color:var(--red)">ยังไม่ได้ใส่</span>'} ›</b></div>`:''}
    ${mix.length?`<div class="card"><h2>สัดส่วน</h2><div style="display:flex;height:14px;border-radius:7px;overflow:hidden">${mix.map(([,v,c])=>`<i style="width:${v/T.totalValue*100}%;background:${c}"></i>`).join('')}</div>
      <div class="hint" style="margin-top:6px">${mix.map(([l,v,c])=>`<span style="color:${c}">●</span> ${l} ${(v/T.totalValue*100).toFixed(0)}%`).join(' &nbsp; ')}</div></div>`:''}
    <div class="card"><div class="kpis">
      ${kpi('เงินสด/เงินในบัญชี',fmt(T.cash))}${linkOn()?kpi('เงินเข้า − เงินออกสุทธิ',fmt(T.netInvested)):kpi('เงินลงทุนสุทธิ (ฝาก−ถอน)',fmt(T.netInvested))}
      ${kpi('มูลค่าหุ้นไทย',fmt(T.stockTH))}${kpi('มูลค่าหุ้นสหรัฐ (บาท)',fmt(T.stockUS))}
      ${kpi('มูลค่ากองทุน',fmt(T.fundValue))}${kpi('ปันผลรับ',fmt(T.dividend),'color:var(--ok)')}
      ${kpi('กำไรที่ขายแล้ว',sgn(T.realized)+(T.hasUSD&&T.realizedUSD?`<small style="display:block">หุ้นสหรัฐ ${msg(T.realizedUSD,'USD')}</small>`:''),pcls(T.realized))}
      ${kpi('กำไรที่ยังไม่ขาย',sgn(T.unrealized)+(T.hasUSD&&T.unrealizedUSD?`<small style="display:block">หุ้นสหรัฐ ${msg(T.unrealizedUSD,'USD')}</small>`:''),pcls(T.unrealized))}
      ${kpi('ค่าธรรมเนียม',fmt(T.fees))}</div>
      ${T.hasUSD?'<p class="hint" style="margin:8px 0 0">ตัวเลขของบัญชี USD แปลงเป็นบาทด้วยอัตราแลกเปลี่ยนด้านบน</p>':''}</div>
    <div class="card"><h2>แยกตามบัญชี</h2>${accRows||'<p class="hint">ยังไม่มีข้อมูล</p>'}</div>
    <button class="btn block" onclick="invGo('add')">+ บันทึกรายการลงทุน</button>`;
}

function renderInvHold(){
  const f=$('inv-hold-f')?$('inv-hold-f').value:'';
  let list=INVR.holdings; if(f) list=list.filter(h=>h.asset===f||h.account===f);
  const tv=list.reduce((a,h)=>a+h.valueTHB,0), tc=list.reduce((a,h)=>a+h.valueTHB-h.unrealizedTHB,0);
  const opts=`<option value="">ทั้งหมด</option><option value="STOCK" ${f==='STOCK'?'selected':''}>หุ้น</option><option value="FUND" ${f==='FUND'?'selected':''}>กองทุน</option>`+
    invAccounts().filter(a=>a.kind!=='BANK').map(a=>`<option value="${esc(a.id)}" ${f===a.id?'selected':''}>${esc(a.name)}</option>`).join('');
  $('inv-hold').innerHTML=`<div class="card"><select id="inv-hold-f" onchange="renderInvHold()">${opts}</select>
    <div style="display:flex;justify-content:space-between;margin-top:10px"><span class="hint">มูลค่า ${fmt(tv)} ฿ · ทุน ${fmt(tc)} ฿</span><b style="${pcls(tv-tc)}">${sgn(tv-tc)}</b></div></div>
    <div class="card">${list.length?list.map(h=>`<div class="item" onclick="invAskPrice('${esc(h.symbol)}')" style="cursor:pointer">
      <div class="l"><b>${esc(h.symbol)}</b><span class="hint">${nq(h.qty)} ${h.asset==='FUND'?'หน่วย':'หุ้น'} · ทุนเฉลี่ย ${h.currency==='USD'?'$':''}${nq(h.avg)} · ${esc(h.accountName)}</span>
        <span class="tag">${h.asset==='FUND'?'กองทุน':h.currency==='USD'?'หุ้นสหรัฐ':'หุ้นไทย'}</span>${h.fundTax&&h.fundTax!=='NONE'?`<span class="tag ded">${InvCalc.FUND_TAX_LABEL[h.fundTax]}</span>`:''}${h.noPrice?'<span class="tag no">ยังไม่ใส่ราคา</span>':''}
        ${h.lockedQty?`<span class="hint" style="display:block;color:var(--warn)">ติดเงื่อนไขถือครอง ${nq(h.lockedQty)} หน่วย · ล็อตแรกขายได้ ${shortDate(h.nextUnlock)}</span>`:''}
        ${h.fundTax==='RMF'?'<span class="hint" style="display:block">RMF: ถือ ≥5 ปี และขายได้เมื่ออายุ 55 ปี</span>':''}</div>
      <div class="r"><b>${mf(h.value,h.currency)}</b>${h.currency==='USD'?`<span class="hint">≈ ${fmt(h.valueTHB)} ฿</span>`:''}<span class="hint" style="${pcls(h.unrealized)}">${msg(h.unrealized,h.currency)} (${sgn(h.pct)}%)</span>
        <span class="hint">${h.asset==='FUND'?'NAV':'ราคา'} ${h.noPrice?'-':(h.currency==='USD'?'$':'')+nq(h.price)}${h.priceDate?' · '+shortDate(h.priceDate):''}</span></div></div>`).join('')
      :'<p class="hint">ยังไม่มีหลักทรัพย์ที่ถืออยู่</p>'}
    <p class="hint">แตะที่รายการเพื่ออัปเดตราคาหุ้น / NAV ล่าสุด</p></div>`;
}
async function invAskPrice(sym){
  const cur=INV().prices[sym];
  const v=prompt(`${sym==='USDTHB'?'อัตราแลกเปลี่ยน บาท ต่อ 1 USD':'ราคาล่าสุดของ '+sym}${cur?` (เดิม ${nq(cur.price)} เมื่อ ${shortDate(cur.date)})`:''}`, cur?cur.price:'');
  if(v===null) return; const p=num(v); if(!(p>0)) return toast('ราคาไม่ถูกต้อง');
  INV().prices[sym]={price:p,date:today(),updatedAt:now()}; markDirty(); await saveLocal(); renderInv(); toast('อัปเดตราคา '+sym+' แล้ว'); sync();
}

function renderInvTx(){
  const fa=$('inv-tx-a')?$('inv-tx-a').value:'', ft=$('inv-tx-t')?$('inv-tx-t').value:'', fy=$('inv-tx-y')?$('inv-tx-y').value:String(new Date().getFullYear());
  const rows=INVR.txs.filter(t=>(!fa||t.account===fa||t.toAccount===fa||t.cashAccount===fa)&&(!ft||(ft==='INV'?!t.fromApp:ft==='APP'?!!t.fromApp:t.type===ft))&&(!fy||t.date.startsWith(fy))).reverse();
  const fxOf=id=>{ const s=INVR.accounts.find(x=>x.id===id); return s?s.fx:1; };
  const real=rows.reduce((a,t)=>a+(t.realized||0)*fxOf(t.account),0);
  const years=[...new Set(INVR.txs.map(t=>t.date.slice(0,4)).concat(String(new Date().getFullYear())))].sort().reverse();
  $('inv-tx').innerHTML=`<div class="card"><div class="row">
      <select id="inv-tx-y" onchange="renderInvTx()"><option value="">ทุกปี</option>${years.map(y=>`<option value="${y}" ${y===fy?'selected':''}>พ.ศ. ${+y+543}</option>`).join('')}</select>
      <select id="inv-tx-t" onchange="renderInvTx()"><option value="">ทุกประเภท</option><option value="INV" ${ft==='INV'?'selected':''}>เฉพาะรายการลงทุน</option><option value="APP" ${ft==='APP'?'selected':''}>จากรายรับ-รายจ่าย</option>${Object.entries(INV_TYPES).map(([k,v])=>`<option value="${k}" ${k===ft?'selected':''}>${v.th}</option>`).join('')}</select></div>
      <select id="inv-tx-a" onchange="renderInvTx()" style="margin-top:8px"><option value="">ทุกบัญชี</option>${invAccounts().map(a=>`<option value="${esc(a.id)}" ${a.id===fa?'selected':''}>${esc(a.name)}</option>`).join('')}</select>
      <p class="hint" style="margin:8px 0 0">${rows.length} รายการ${rows.some(t=>t.realized!=null)?` · กำไรจากการขาย <b style="${pcls(real)}">${sgn(real)} ฿</b>`:''}</p></div>
    <div class="card">${rows.length?rows.map(t=>{
      const out=['WITHDRAW','BUY','FEE'].includes(t.type);
      if(t.fromApp) return `<div class="item"><div class="l"><span class="tag">${t.fromApp==='inc'?'💵 รายรับ':'🧾 รายจ่าย'}</span><span class="hint">${shortDate(t.date)} · ${esc(t.src)}</span>
        <div style="font-size:14px">${esc(t.note)} · ${esc(invAcc(t.account).name)}</div><span class="hint">แก้ไข/ยกเลิกที่หน้า${t.fromApp==='inc'?'รายรับ':'รายการจ่าย'}</span></div>
        <div class="r"><b style="${out?'color:var(--red)':'color:var(--ok)'}">${out?'−':'+'}${fmt(t.amount)}</b></div></div>`;
      const ty=INV_TYPES[t.type];
      let d=esc(invAcc(t.account).name);
      if(t.type==='TRANSFER') d+=' → '+esc(invAcc(t.toAccount).name);
      const c=curA(t.account);
      if(t.type==='BUY'||t.type==='SELL') d=`<b style="display:inline">${esc(t.symbol)}</b> ${nq(t.qty)} @ ${c==='USD'?'$':''}${nq(t.price)} · ${d}`;
      if(t.type==='TRANSFER'&&t.toAmount) d+=` <span class="hint">(ได้รับ ${mf(t.toAmount,curA(t.toAccount))} · อัตรา ${nq(t.rate)})</span>`;
      if(t.type==='DIVIDEND'&&t.symbol) d=`<b style="display:inline">${esc(t.symbol)}</b> · ${d}`;
      if(t.cashAccount&&t.cashAccount!==t.account) d+=` <span class="hint">(${out?'ตัดเงินจาก':'เงินเข้า'} ${esc(invAcc(t.cashAccount).name)})</span>`;
      return `<div class="item"><div class="l"><span class="tag">${ty.ic} ${ty.th}${t.asset==='FUND'&&(t.type==='BUY'||t.type==='SELL')?'กองทุน':(t.type==='BUY'||t.type==='SELL')?'หุ้น':''}</span><span class="hint">${shortDate(t.date)}</span>
        <div style="font-size:14px">${d}</div>${t.note?`<span class="hint">${esc(t.note)}</span>`:''}${t.warn?`<span class="hint" style="display:block;color:var(--warn)">⚠️ ${esc(t.warn)}</span>`:''}
        <div class="links" style="margin-left:-8px"><a href="#" onclick="invEdit('${esc(t.id)}');return false">แก้ไข</a><a href="#" style="color:var(--red)" onclick="invDel('${esc(t.id)}');return false">ลบ</a></div></div>
        <div class="r"><b style="${t.type==='TRANSFER'?'':out?'color:var(--red)':'color:var(--ok)'}">${t.type==='TRANSFER'?'':out?'−':'+'}${mf(t.amount,c)}</b>
        ${t.realized!=null?`<span class="hint" style="${pcls(t.realized)}">กำไร ${msg(t.realized,c)}</span>`:''}${t.fee?`<span class="hint">ค่าธรรมเนียม ${mf(t.fee,c)}</span>`:''}</div></div>`;
    }).join(''):'<p class="hint">ไม่มีรายการ</p>'}</div>`;
}
async function invDel(id){
  if(!confirm('ลบรายการนี้?')) return;
  const t=Object.assign({},INV().txs[id],{deleted:true,updatedAt:now()});
  const chk=invRun(t); if(chk.errors.length) return toast('ลบไม่ได้: '+chk.errors[0],5000);
  INV().txs[id]=t; markDirty(); await saveLocal(); renderInv(); toast('ลบแล้ว'); sync();
}

/* ===================== ฟอร์มบันทึก ===================== */
function renderInvForm(){
  if($('iv-types').dataset.ready) { ivFillAccounts(); ivPreview(); return; }
  $('iv-types').dataset.ready='1';
  $('iv-types').innerHTML=Object.entries(INV_TYPES).map(([k,v])=>`<button type="button" data-t="${k}">${v.ic} ${v.th}</button>`).join('');
  $('iv-types').querySelectorAll('button').forEach(b=>b.onclick=()=>ivSetType(b.dataset.t));
  $('iv-date').value=today();
  ivSetType(invType);
}
function ivSetType(t){
  invType=t; invFeeManual=false;
  $('iv-types').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));
  ivFillAccounts(); ivLayout(); ivPreview();
}
const ivKind = () => invAcc($('iv-acc').value).kind;
function ivFillAccounts(){
  const keep=$('iv-acc').value, keepTo=$('iv-to').value, keepCash=$('iv-cash').value;
  let accs=invAccounts().filter(a=>a.active||invEditId);
  if(['BUY','SELL','DIVIDEND'].includes(invType)) accs=accs.filter(a=>a.kind!=='BANK');
  const opt=a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`;
  $('iv-acc').innerHTML=accs.map(opt).join('');
  const all=invAccounts().filter(a=>a.active||invEditId);
  $('iv-to').innerHTML=all.map(opt).join('');
  if(keep&&accs.some(a=>a.id===keep)) $('iv-acc').value=keep;
  // บัญชีที่ตัด/รับเงินต้องเป็นสกุลเงินเดียวกับบัญชีหลักทรัพย์
  const c=curA($('iv-acc').value);
  $('iv-cash').innerHTML=all.filter(a=>(a.currency||'THB')===c).map(opt).join('');
  if(keepTo) $('iv-to').value=keepTo;
  if(keepCash && [...$('iv-cash').options].some(o=>o.value===keepCash)) $('iv-cash').value=keepCash; else ivDefaultCash();
  const syms=new Set([...Object.keys(INV().prices),...Object.values(INV().txs).map(t=>t.symbol).filter(Boolean)]);
  $('iv-syms').innerHTML=[...syms].sort().map(s=>`<option value="${esc(s)}">`).join('');
}
function ivDefaultCash(){
  // หุ้น: ใช้เงินในพอร์ตหุ้นเอง · กองทุน: ตัดเงินจากบัญชีธนาคารบัญชีแรก
  const a=invAcc($('iv-acc').value);
  const bank=defaultBank();
  $('iv-cash').value = (a.kind==='FUND' && bank && (a.currency||'THB')==='THB') ? bank.id : a.id;
}
function ivLayout(){
  const t=invType, trade=t==='BUY'||t==='SELL', fund=ivKind()==='FUND';
  const show=(id,on)=>$(id).classList.toggle('hidden',!on);
  show('iv-g-to', t==='TRANSFER');
  show('iv-g-sym', trade||t==='DIVIDEND');
  show('iv-g-ftax', trade&&fund&&t==='BUY');
  show('iv-g-stock', trade&&!fund);
  show('iv-g-fund', trade&&fund);
  show('iv-g-amt', !trade);
  show('iv-g-cash', trade||t==='DIVIDEND');
  const c=curA($('iv-acc').value), cTo=curA($('iv-to').value), u=c==='USD'?'USD':'บาท';
  const fxT = t==='TRANSFER' && c!==cTo, fxD = (t==='DEPOSIT'||t==='WITHDRAW') && c==='USD';
  show('iv-g-fx', fxT||fxD); show('iv-g-toamt', fxT);
  $('iv-toamt-l').textContent = `ได้รับ (${cTo==='USD'?'USD':'บาท'})`;
  $('iv-price-l').textContent = `ราคาต่อหุ้น (${u})`;
  $('iv-fee-u').textContent = `(${u})`;
  $('iv-acc-l').textContent = t==='TRANSFER'?'โอนจาก':trade?(fund?'บัญชีกองทุน':'พอร์ตหุ้น'):'บัญชี';
  $('iv-sym-l').textContent = fund?'ชื่อย่อกองทุน':'ชื่อหุ้น';
  $('iv-amt-l').textContent = (t==='DIVIDEND'?'ปันผลที่ได้รับสุทธิ (หลังหักภาษี ณ ที่จ่าย)':t==='TRANSFER'&&c!==cTo?'จำนวนเงินที่โอนออก':'จำนวนเงิน')+` (${u})`;
  $('iv-cash-l').textContent = t==='BUY'?'ตัดเงินจากบัญชี':'รับเงินเข้าบัญชี';
  $('iv-f-amt-l').textContent = t==='BUY'?'จำนวนเงินที่ซื้อ (บาท)':'จำนวนเงินที่ได้รับ (บาท)';
}
function ivAutoFee(){
  if(invFeeManual||!(invType==='BUY'||invType==='SELL')||ivKind()!=='STOCK') return;
  const f=InvCalc.calcFee(invAcc($('iv-acc').value), $('iv-qty').value, $('iv-price').value);
  $('iv-fee').value = f ? f.toFixed(2) : '';
}
function ivFxCalc(src){
  // อัตรา = บาทต่อ 1 USD · THB→USD: ได้รับ = บาท ÷ อัตรา · USD→THB: ได้รับ = USD × อัตรา
  if($('iv-g-toamt').classList.contains('hidden')) return;
  const rate=num($('iv-rate').value), amt=num($('iv-amt').value), got=num($('iv-toamt').value);
  const toUSD = curA($('iv-to').value)==='USD';
  if(src==='toamt'){ if(amt&&got) $('iv-rate').value=(Math.round((toUSD?amt/got:got/amt)*10000)/10000).toString(); return; }
  if(rate>0&&amt) $('iv-toamt').value=(Math.round((toUSD?amt/rate:amt*rate)*100)/100).toFixed(2);
}
function curRate(){ const p=INV().prices.USDTHB; return p?p.price:''; }
function ivFundCalc(src){
  // ซื้อ: ใส่เงิน + NAV → หน่วย · ขาย: ใส่หน่วย + NAV → เงิน (แก้ทับได้)
  const nav=num($('iv-nav').value), units=num($('iv-units').value), amt=num($('iv-famt').value);
  if(!(nav>0)) return;
  if(invType==='BUY' && src!=='units' && amt) $('iv-units').value=(Math.floor(amt/nav*10000)/10000).toString();
  if(invType==='SELL' && src!=='amt' && units) $('iv-famt').value=(Math.round(units*nav*100)/100).toFixed(2);
}
function ivRead(){
  const t=invType, trade=t==='BUY'||t==='SELL', fund=ivKind()==='FUND';
  const o={ id:invEditId||('IV'+now().toString(36)+Math.random().toString(36).slice(2,6)), type:t, date:$('iv-date').value,
    account:$('iv-acc').value, toAccount:'', cashAccount:'', symbol:'', asset:'', fundTax:'', qty:0, price:0, fee:0, amount:0,
    note:$('iv-note').value.trim(), createdAt: invEditId ? INV().txs[invEditId].createdAt : now(), updatedAt:now() };
  if(t==='TRANSFER') o.toAccount=$('iv-to').value;
  if(trade||t==='DIVIDEND'){ o.symbol=$('iv-sym').value.trim().toUpperCase(); o.cashAccount=$('iv-cash').value; o.asset=fund?'FUND':'STOCK'; }
  if(trade && !fund){ o.qty=num($('iv-qty').value); o.price=num($('iv-price').value); o.fee=num($('iv-fee').value);
    const g=o.qty*o.price; o.amount=Math.round((t==='BUY'?g+o.fee:g-o.fee)*100)/100; }
  else if(trade && fund){ o.qty=num($('iv-units').value); o.price=num($('iv-nav').value); o.amount=num($('iv-famt').value); o.fundTax=t==='BUY'?$('iv-ftax').value:''; }
  else o.amount=num($('iv-amt').value);
  if(!$('iv-g-fx').classList.contains('hidden')){ o.rate=num($('iv-rate').value); if(t==='TRANSFER') o.toAmount=num($('iv-toamt').value); }
  return o;
}
function ivValidate(o){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) return 'กรุณาเลือกวันที่';
  if(!o.account) return 'กรุณาเลือกบัญชี';
  if(o.type==='TRANSFER'&&o.toAccount===o.account) return 'บัญชีต้นทางและปลายทางต้องไม่ซ้ำกัน';
  if((o.type==='BUY'||o.type==='SELL')){
    if(!o.symbol) return o.asset==='FUND'?'กรุณาใส่ชื่อกองทุน':'กรุณาใส่ชื่อหุ้น';
    if(!(o.qty>0)||!(o.price>0)) return o.asset==='FUND'?'ใส่จำนวนหน่วยและ NAV':'ใส่จำนวนหุ้นและราคา';
  }
  if(!(o.amount>0)) return 'จำนวนเงินต้องมากกว่า 0';
  if(o.fee<0) return 'ค่าธรรมเนียมติดลบไม่ได้';
  if(o.type==='TRANSFER' && curA(o.account)!==curA(o.toAccount) && !(o.rate>0&&o.toAmount>0)) return 'โอนต่างสกุลเงิน ใส่อัตราแลกเปลี่ยนและยอดที่ได้รับ';
  if(o.cashAccount && curA(o.cashAccount)!==curA(o.account)) return 'บัญชีที่ตัด/รับเงินต้องเป็นสกุลเงินเดียวกัน';
  return '';
}
function ivPreview(){
  if(!INVR) return;
  const o=ivRead(), C=INVR.accounts.find(a=>a.id===(o.cashAccount||o.account)), A=INVR.accounts.find(a=>a.id===o.account);
  let h='';
  const fmt=v=>mf(v,curA(o.account)), sgn=v=>msg(v,curA(o.account)), fmtC=(v,id)=>mf(v,curA(id));
  if(o.type==='BUY'||o.type==='SELL'){
    if(o.asset==='STOCK') h=`มูลค่า ${fmt(o.qty*o.price)} ${o.type==='BUY'?'+':'−'} ค่าธรรมเนียม ${fmt(o.fee)} = <b>${fmt(o.amount)}</b>${curA(o.account)==='USD'&&curRate()?` ≈ ${mf(o.amount*curRate(),'THB')} ฿`:''}<br>`;
    else h=`${nq(o.qty)} หน่วย × NAV ${nq(o.price)} ≈ ${fmt(o.qty*o.price)} · ใช้ยอดเงิน <b>${fmt(o.amount)}</b><br>`;
    const hd=A&&A.holdings.find(x=>x.symbol===o.symbol);
    if(o.type==='BUY'&&C){ const left=C.cash-o.amount; h+=`เงินสดใน "${esc(C.name)}" หลังซื้อ ≈ <b style="${left<0?'color:var(--red)':''}">${fmt(left)}</b>${left<0?' (เงินไม่พอ)':''}`; }
    if(o.type==='SELL'){ if(hd){ const pl=o.amount-hd.avg*o.qty; h+=`ถืออยู่ ${nq(hd.qty)} ทุนเฉลี่ย ${nq(hd.avg)} → กำไร/ขาดทุน ≈ <b style="${pcls(pl)}">${sgn(pl)}</b>${o.qty>hd.qty+1e-7?' <span style="color:var(--red)">(ขายเกินที่ถือ)</span>':''}`;
      if(hd.lockedQty) h+=`<br><span style="color:var(--warn)">⚠️ มี ${nq(hd.lockedQty)} หน่วยยังไม่ครบกำหนดถือครอง</span>`; }
      else if(o.symbol) h+='<span style="color:var(--red)">ไม่มีหลักทรัพย์นี้ในบัญชีนี้</span>'; }
    if(o.type==='BUY'&&o.fundTax&&o.fundTax!=='NONE') h+=`<br>ยอดซื้อนี้จะถูกนำไปลดหย่อนในหน้าภาษีปี ${+o.date.slice(0,4)+543} ให้อัตโนมัติ${o.fundTax==='THAIESG'?` · ถือครอง ${InvCalc.lockYears('THAIESG',+o.date.slice(0,4))} ปี`:''}`;
  } else if(A){
    if(o.type==='TRANSFER'){ const B=INVR.accounts.find(a=>a.id===o.toAccount), got=o.toAmount>0?o.toAmount:o.amount; h=`ต้นทาง ${fmt(A.cash)} → ${fmt(A.cash-o.amount)}`+(B?`<br>ปลายทาง ${fmtC(B.cash,B.id)} → ${fmtC(B.cash+got,B.id)}`:''); }
    else if(o.type==='DIVIDEND'&&C) h=`เงินสดใน "${esc(C.name)}" ${fmt(C.cash)} → ${fmt(C.cash+o.amount)}`;
    else { const out=o.type==='WITHDRAW'||o.type==='FEE', v=out?A.cash-o.amount:A.cash+o.amount; h=`เงินสดคงเหลือ ${fmt(A.cash)} → <b style="${v<0?'color:var(--red)':''}">${fmt(v)}</b>`; }
  }
  $('iv-prev').innerHTML=h;
}
function ivOnInput(e){
  const id=e&&e.target&&e.target.id;
  if(id==='iv-fee') invFeeManual=true;
  if(id==='iv-acc'){ ivDefaultCash(); ivLayout(); }
  if(id==='iv-acc'||id==='iv-to'){ ivFillAccounts(); ivLayout(); if(!$('iv-g-fx').classList.contains('hidden')&&!$('iv-rate').value) $('iv-rate').value=curRate(); }
  if(id==='iv-rate'||id==='iv-amt') ivFxCalc('rate'); else if(id==='iv-toamt') ivFxCalc('toamt');
  if(id==='iv-units') ivFundCalc('units'); else if(id==='iv-famt') ivFundCalc('amt'); else if(id==='iv-nav') ivFundCalc('nav');
  ivAutoFee(); ivPreview();
}
async function ivSave(){
  const o=ivRead(), err=ivValidate(o); if(err) return toast(err);
  const chk=invRun(o); if(chk.errors.length) return toast(chk.errors[0],5000);
  const I=INV(), editing=!!invEditId;
  I.txs[o.id]=o;
  if((o.type==='BUY'||o.type==='SELL') && (!I.prices[o.symbol] || I.prices[o.symbol].date<=o.date)) I.prices[o.symbol]={price:o.price,date:o.date,updatedAt:now()};
  if(o.rate>0 && (!I.prices.USDTHB || I.prices.USDTHB.date<=o.date)) I.prices.USDTHB={price:o.rate,date:o.date,updatedAt:now()};
  markDirty(); await saveLocal();
  toast(editing?'แก้ไขแล้ว':'บันทึกแล้ว');
  const keepAcc=o.account, keepCash=o.cashAccount;
  ivReset(); $('iv-acc').value=keepAcc; ivLayout(); if(keepCash) $('iv-cash').value=keepCash;
  INVR=invRun(); ivPreview(); sync();
  if(editing) invGo('tx');
}
function ivReset(){
  invEditId=''; invFeeManual=false;
  ['iv-quick','iv-sym','iv-qty','iv-price','iv-fee','iv-amt','iv-units','iv-nav','iv-famt','iv-note','iv-rate','iv-toamt'].forEach(i=>$(i).value='');
  $('iv-qmsg').textContent=''; $('iv-ftax').value='NONE'; $('iv-date').value=today();
  $('iv-title').textContent='บันทึกรายการลงทุน'; $('iv-cancel').classList.add('hidden');
  ivFillAccounts();
}
function invEdit(id){
  const t=INV().txs[id]; if(!t) return;
  invView='add'; renderInv(); invEditId=id; ivSetType(t.type); invFeeManual=true;
  $('iv-acc').value=t.account; $('iv-to').value=t.toAccount||''; ivFillAccounts(); ivLayout();
  $('iv-date').value=t.date; $('iv-cash').value=t.cashAccount||t.account; $('iv-rate').value=t.rate||''; $('iv-toamt').value=t.toAmount||'';
  $('iv-sym').value=t.symbol||''; $('iv-note').value=t.note||'';
  if(t.asset==='FUND'){ $('iv-units').value=t.qty||''; $('iv-nav').value=t.price||''; $('iv-famt').value=t.amount||''; $('iv-ftax').value=t.fundTax||'NONE'; }
  else { $('iv-qty').value=t.qty||''; $('iv-price').value=t.price||''; $('iv-fee').value=t.fee||''; $('iv-amt').value=t.amount||''; }
  $('iv-title').textContent='แก้ไขรายการ'; $('iv-cancel').classList.remove('hidden'); ivPreview(); window.scrollTo(0,0);
}

/* ---------- พิมพ์เร็ว ---------- */
const IV_WORDS = {'ฝาก':'DEPOSIT','ถอน':'WITHDRAW','โอน':'TRANSFER','ย้าย':'TRANSFER','ซื้อ':'BUY','ขาย':'SELL','ปันผล':'DIVIDEND','แลก':'TRANSFER','ค่าธรรมเนียม':'FEE','ค่าใช้จ่าย':'FEE','buy':'BUY','sell':'SELL','div':'DIVIDEND'};
function ivQuick(){
  const raw=$('iv-quick').value.trim(), msg=$('iv-qmsg'); if(!raw){ msg.textContent=''; return; }
  let us=/\$|\b(us|usd)\b|สหรัฐ|อเมริกา/i.test(raw);
  let words=raw.replace(/,/g,'').replace(/@/g,' ').replace(/\$/g,' ').replace(/\b(us|usd)\b/ig,' ').replace(/(หุ้น)?(สหรัฐ|อเมริกา)/g,' ').replace(/([ก-๙]+)/g,' $1 ').trim().split(/\s+/);
  // รองรับคำติดกัน เช่น "ซื้อกอง", "ขายหุ้น", "ฝากเงิน"
  const w0=words[0].toLowerCase(), key=Object.keys(IV_WORDS).sort((x,y)=>y.length-x.length).find(k=>w0.startsWith(k));
  if(key && w0!==key){ const rest=words[0].slice(key.length); words.splice(0,1,key,...(rest&&rest!=='เงิน'?[rest]:[])); }
  const type=key?IV_WORDS[key]:undefined, exch=key==='แลก';
  if(exch) us=true;
  if(!type){ msg.innerHTML='<span style="color:var(--warn)">ขึ้นต้นด้วย ฝาก / ถอน / โอน / แลก / ซื้อ / ขาย / ปันผล</span>'; return; }
  words=words.slice(1);
  let fund=false;
  if(words[0]==='กอง'||words[0]==='กองทุน'){ fund=true; words=words.slice(1); }
  if(words[0]==='หุ้น') words=words.slice(1);
  const isNum=w=>/^\d+(\.\d+)?$/.test(w);
  const nums=words.filter(isNum).map(Number);
  const sym=(words.find(w=>/^[A-Za-z][A-Za-z0-9.\-]*$/.test(w))||'').toUpperCase();
  const taxWord=words.find(w=>/^(rmf|ssf|esg|thaiesg|thaiesgx|esgx)$/i.test(w));
  const note=words.filter(w=>!isNum(w)&&w.toUpperCase()!==sym&&w!==taxWord).join(' ');
  if(type!==invType) ivSetType(type);
  const accOf=(kind,cur)=>{ const l=invAccounts().filter(a=>a.active&&a.kind===kind); return (cur?l.find(a=>(a.currency||'THB')===cur):null)||l[0]; };
  const usAcc=()=>invAccounts().find(a=>a.active&&a.currency==='USD'&&a.kind==='STOCK')||invAccounts().find(a=>a.active&&a.currency==='USD');
  if(type==='BUY'||type==='SELL'||type==='DIVIDEND'){
    const known=Object.values(INV().txs).find(t=>t.symbol===sym&&t.asset);
    if(!fund && known && known.asset==='FUND') fund=true;
    const target = known ? invAcc(known.account) : fund ? accOf('FUND') : us ? (usAcc()||accOf('STOCK')) : accOf('STOCK','THB');
    if(target && $('iv-acc').value!==target.id){ $('iv-acc').value=target.id; ivFillAccounts(); ivDefaultCash(); }
    ivLayout(); $('iv-sym').value=sym; invFeeManual=false;
  }
  if(type==='BUY'||type==='SELL'){
    if(ivKind()==='FUND'){
      // ซื้อกอง: <จำนวนเงิน> <NAV> · ขายกอง: <หน่วย> <NAV>
      $('iv-nav').value=nums[1]||'';
      if(type==='BUY'){ $('iv-famt').value=nums[0]||''; $('iv-units').value=''; ivFundCalc('amt'); }
      else { $('iv-units').value=nums[0]||''; $('iv-famt').value=''; ivFundCalc('units'); }
      if(type==='BUY'&&taxWord) $('iv-ftax').value=/rmf/i.test(taxWord)?'RMF':/ssf/i.test(taxWord)?'SSF':'THAIESG';
      else if(type==='BUY'&&known) $('iv-ftax').value=known.fundTax||'NONE';
    } else {
      $('iv-qty').value=nums[0]||''; $('iv-price').value=nums[1]||'';
      if(nums[2]!=null){ $('iv-fee').value=nums[2]; invFeeManual=true; } else ivAutoFee();
    }
  } else {
    $('iv-amt').value=nums[0]||'';
    if(type==='TRANSFER'){
      // โอน 20000 → เข้าพอร์ตหุ้นไทย · แลก 10000 32.5 / โอน 10000 us 32.5 → บาทเข้าบัญชี USD ที่อัตรา 32.5
      const b=defaultBank(), p= us ? usAcc() : accOf(fund?'FUND':'STOCK','THB');
      if(b) $('iv-acc').value=b.id; if(p) $('iv-to').value=p.id;
      ivFillAccounts(); ivLayout();
      if(!$('iv-g-fx').classList.contains('hidden')){ $('iv-rate').value=nums[1]||curRate(); ivFxCalc('rate'); }
    }
    if(type==='DEPOSIT'||type==='WITHDRAW'){ const b=defaultBank(); if(b) $('iv-acc').value=b.id; ivFillAccounts(); ivLayout(); }
  }
  if(note) $('iv-note').value=note;
  ivPreview();
  const trade=type==='BUY'||type==='SELL', ok=trade?(sym&&nums[0]&&nums[1]):nums[0];
  msg.innerHTML = ok ? '<span style="color:var(--ok)">✓ เติมฟอร์มให้แล้ว ตรวจด้านล่างแล้วกดบันทึก</span>'
    : `<span style="color:var(--warn)">${trade?(ivKind()==='FUND'?(type==='BUY'?'ใส่ ชื่อกอง จำนวนเงิน NAV':'ใส่ ชื่อกอง จำนวนหน่วย NAV'):'ใส่ ชื่อหุ้น จำนวน ราคา'):'ใส่จำนวนเงิน'}</span>`;
}

/* ===================== บัญชีและราคา ===================== */
function feeText(a){
  if(a.kind!=='STOCK') return '';
  const u=a.currency==='USD'?'$':'';
  let t=` · ค่าคอม ${a.commission}%`;
  if(num(a.perShare)>0) t+=` หรือ ${u}${a.perShare}/หุ้น เมื่อ ≥ ${u}${fmt(a.perShareMin)} (ที่ถูกกว่า)`;
  if(num(a.minFee)>0) t+=` ขั้นต่ำ ${u}${fmt(a.minFee)}`;
  return t+(a.vat===false?'':' + VAT');
}
function renderInvAcc(){
  const I=INV();
  const cashOf=id=>{ const s=INVR&&INVR.accounts.find(x=>x.id===id); return s?mf(s.cash,s.currency):'-'; };
  $('inv-acc').innerHTML=`<div class="card"><h2>เชื่อมกับรายรับ-รายจ่าย</h2>
      <label style="display:flex;gap:10px;align-items:center;font-size:15px;color:var(--tx)"><input type="checkbox" style="width:22px;height:22px" ${linkOn()?'checked':''} onchange="invLinkToggle(this.checked)"> นำรายรับ (ยอดรับสุทธิ) และรายจ่าย มาคำนวณยอดเงินในบัญชี</label>
      <p class="hint" style="margin:8px 0 0">บัญชีธนาคาร/เงินสด ใช้ชุดเดียวกับ ตั้งค่า → "บัญชี/กระเป๋าเงินที่ใช้" · ครั้งแรกให้บันทึก "ฝากเงินเข้า" เป็นยอดคงเหลือยกมาของแต่ละบัญชี</p></div>
    <div class="card"><h2>บัญชีในส่วนลงทุน</h2>${invAccounts().map(a=>a.linked?`<div class="item" onclick="go('p-set')" style="cursor:pointer">
      <div class="l"><b>${esc(a.name)}</b><span class="hint">${ACC_KIND.BANK} · เชื่อมกับรายรับ-รายจ่าย</span>${a.active?'':'<span class="tag">ไม่อยู่ในตั้งค่าแล้ว</span>'}</div>
      <div class="r"><b>${cashOf(a.id)}</b><span class="hint">ชื่อแก้ที่ตั้งค่า</span></div></div>`
      :`<div class="item" onclick="invAccEdit('${esc(a.id)}')" style="cursor:pointer">
      <div class="l"><b>${esc(a.name)}</b><span class="hint">${ACC_KIND[a.kind]}${a.currency==='USD'?' · USD':''}${feeText(a)}</span>${a.active?'':'<span class="tag">ปิดใช้งาน</span>'}</div>
      <div class="r"><b>${cashOf(a.id)}</b><span class="hint">แก้ไข ›</span></div></div>`).join('')}
    <div class="row" style="margin-top:8px"><button class="btn sec" onclick="invAccEdit('')">+ เพิ่มบัญชี / พอร์ต</button><button class="btn sec" onclick="invAccEdit('','dime-us')">+ Dime! หุ้นสหรัฐ</button></div></div>
    <div class="card hidden" id="ia-form"><h2 id="ia-title"></h2><input type="hidden" id="ia-id">
      <label>ชื่อ</label><input id="ia-name" placeholder="เช่น Dime! หุ้นไทย, พอร์ต Streaming">
      <div class="row"><div><label>ประเภท</label><select id="ia-kind" onchange="iaKind()">${Object.entries(ACC_KIND).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label>สกุลเงิน</label><select id="ia-cur" onchange="iaKind()"><option value="THB">บาท (THB)</option><option value="USD">ดอลลาร์ (USD)</option></select></div></div>
      <div id="ia-com-g">
        <div class="row"><div><label>ค่าคอม % ของมูลค่า</label><input id="ia-com" inputmode="decimal"></div><div><label id="ia-min-l">ค่าคอมขั้นต่ำ</label><input id="ia-min" inputmode="decimal"></div></div>
        <div class="row"><div><label id="ia-ps-l">หรือคิดต่อหุ้น</label><input id="ia-ps" inputmode="decimal" placeholder="ไม่ใช้ เว้นว่าง"></div><div><label id="ia-psm-l">เมื่อมูลค่าตั้งแต่</label><input id="ia-psm" inputmode="decimal"></div></div>
        <label style="display:flex;gap:10px;align-items:center;font-size:15px;color:var(--tx);margin-top:10px"><input type="checkbox" id="ia-vat" style="width:22px;height:22px"> บวก VAT 7% ของค่าคอม</label>
        <p class="hint" style="margin:6px 0 0">ค่าธรรมเนียมในฟอร์มคำนวณให้อัตโนมัติและแก้ได้ทุกรายการ ให้ยึดตามใบยืนยันการซื้อขายจริง (เช่น สิทธิ์เทรดฟรี หรือค่าธรรมเนียม SEC ของหุ้นสหรัฐ)</p>
      </div>
      <label>สถานะ</label><select id="ia-active"><option value="1">ใช้งาน</option><option value="0">ปิด (ซ่อนจากฟอร์ม)</option></select>
      <div class="row" style="margin-top:12px"><button class="btn" onclick="invAccSave()">บันทึก</button><button class="btn sec" onclick="$('ia-form').classList.add('hidden')">ยกเลิก</button></div></div>
    <div class="card"><h2>ราคาหุ้น / NAV / อัตราแลกเปลี่ยน</h2>${Object.keys(I.prices).sort().map(s=>`<div class="item" onclick="invAskPrice('${esc(s)}')" style="cursor:pointer"><div class="l"><b>${s==='USDTHB'?'💱 USD/THB':esc(s)}</b><span class="hint">${shortDate(I.prices[s].date)}</span></div><div class="r">${nq(I.prices[s].price)}</div></div>`).join('')||'<p class="hint">ราคาจะถูกเพิ่มเมื่อบันทึกซื้อขาย</p>'}
      ${I.prices.USDTHB?'':'<button class="btn sec" style="width:100%;margin-top:8px" onclick="invAskPrice(\'USDTHB\')">ใส่อัตราแลกเปลี่ยน USD/THB</button>'}
      <p class="hint">ราคาที่ใช้คำนวณมูลค่าปัจจุบัน แตะเพื่ออัปเดต · ทุกครั้งที่บันทึกซื้อ/ขาย/แลกเงิน ระบบใช้ราคานั้นเป็นราคาล่าสุดให้</p></div>`;
}
async function invLinkToggle(on){
  INV().opt={linkApp:!!on,updatedAt:now()}; markDirty(); await saveLocal(); renderInv(); sync();
}
function iaKind(){
  const stock=$('ia-kind').value==='STOCK', u=$('ia-cur').value==='USD'?'USD':'บาท';
  $('ia-com-g').classList.toggle('hidden',!stock);
  $('ia-min-l').textContent=`ค่าคอมขั้นต่ำ (${u})`; $('ia-ps-l').textContent=`หรือคิดต่อหุ้น (${u})`; $('ia-psm-l').textContent=`เมื่อมูลค่าตั้งแต่ (${u})`;
}
function invAccEdit(id, preset){
  // Dime! หุ้นสหรัฐ (Smart Commission): 0.15% · มูลค่า ≥ $3,000 คิด $0.08/หุ้น หรือ 0.15% แล้วแต่อันไหนถูกกว่า
  const a=id?INV().accounts[id]
    : preset==='dime-us' ? {name:'Dime! หุ้นสหรัฐ',kind:'STOCK',currency:'USD',commission:0.15,minFee:0,perShare:0.08,perShareMin:3000,vat:false,active:true}
    : {kind:'STOCK',currency:'THB',commission:0.157,minFee:50,vat:true,active:true,name:''};
  $('ia-form').classList.remove('hidden'); $('ia-title').textContent=id?'แก้ไขบัญชี':'เพิ่มบัญชี';
  $('ia-id').value=id; $('ia-name').value=a.name; $('ia-kind').value=a.kind; $('ia-cur').value=a.currency||'THB';
  $('ia-com').value=a.commission||0; $('ia-min').value=a.minFee||0; $('ia-ps').value=a.perShare||''; $('ia-psm').value=a.perShareMin||'';
  $('ia-vat').checked=a.vat!==false; $('ia-active').value=a.active?'1':'0';
  iaKind(); $('ia-form').scrollIntoView({behavior:'smooth'});
}
async function invAccSave(){
  const name=$('ia-name').value.trim(); if(!name) return toast('กรุณาใส่ชื่อ');
  const id=$('ia-id').value||('AC'+now().toString(36));
  const old=INV().accounts[id];
  if(old && (old.currency||'THB')!==$('ia-cur').value && Object.values(INV().txs).some(t=>!t.deleted&&[t.account,t.toAccount,t.cashAccount].includes(id)))
    return toast('บัญชีนี้มีรายการแล้ว เปลี่ยนสกุลเงินไม่ได้ ให้สร้างบัญชีใหม่แทน',5000);
  INV().accounts[id]={id,name,kind:$('ia-kind').value,currency:$('ia-cur').value,commission:num($('ia-com').value),minFee:num($('ia-min').value),
    perShare:num($('ia-ps').value),perShareMin:num($('ia-psm').value),vat:$('ia-vat').checked,active:$('ia-active').value==='1',updatedAt:now()};
  markDirty(); await saveLocal(); renderInv(); toast('บันทึกบัญชีแล้ว'); sync();
  if(!INV().prices.USDTHB && $('ia-cur').value==='USD') setTimeout(()=>invAskPrice('USDTHB'),400);
}
