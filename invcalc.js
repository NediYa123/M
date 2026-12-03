/* คำนวณพอร์ตลงทุน (หุ้น + กองทุนรวม) — ใช้ได้ทั้งในเบราว์เซอร์และ Node สำหรับทดสอบ
 * ต้นทุนแบบถัวเฉลี่ย (average cost) · ค่าธรรมเนียมซื้อรวมเป็นต้นทุน
 * t.amount = เงินสดที่จ่ายจริง (BUY) / ที่ได้รับจริง (SELL) / จำนวนเงินของรายการอื่น
 */
(function (root) {
  const EPS = 1e-7;
  const r2 = n => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
  const r4 = n => Math.round(((Number(n) || 0) + Number.EPSILON) * 10000) / 10000;
  const num = n => Number(n) || 0;

  // ระยะถือครองขั้นต่ำของกองลดหย่อน (ปี) ตามปีที่ซื้อ — RMF ไม่คำนวณเพราะขึ้นกับอายุผู้ลงทุน
  function lockYears(fundTax, buyYear) {
    if (fundTax === 'THAIESG') return (buyYear >= 2024 && buyYear <= 2026) ? 5 : 8;
    if (fundTax === 'SSF') return 10;
    return 0;
  }
  function addYears(ymd, y) { const [a, b, c] = ymd.split('-'); return (Number(a) + y) + '-' + b + '-' + c; }
  const FUND_TAX_LABEL = { NONE: 'ทั่วไป', RMF: 'RMF', THAIESG: 'ThaiESG/ESGX', SSF: 'SSF' };

  function compute(accounts, txs, prices, asOf) {
    accounts = accounts || []; prices = prices || {};
    asOf = asOf || new Date().toISOString().slice(0, 10);
    const errors = [], out = [];
    const S = {};
    const accById = {}; accounts.forEach(a => accById[a.id] = a);
    const st = id => S[id] || (S[id] = { id, cash: 0, deposit: 0, withdraw: 0, tin: 0, tout: 0, div: 0, fees: 0, realized: 0, hold: {} });
    accounts.forEach(a => st(a.id));
    const list = (txs || []).filter(t => !t.deleted)
      .sort((a, b) => a.date === b.date ? (num(a.createdAt) - num(b.createdAt)) : a.date.localeCompare(b.date));

    for (const t of list) {
      const A = st(t.account), C = st(t.cashAccount || t.account);
      const amt = num(t.amount), qty = num(t.qty), fee = num(t.fee);
      const r = Object.assign({}, t, { realized: null, warn: '' });
      switch (t.type) {
        case 'DEPOSIT': A.cash += amt; A.deposit += amt; break;
        case 'WITHDRAW': A.cash -= amt; A.withdraw += amt; break;
        case 'TRANSFER': { const B = st(t.toAccount); A.cash -= amt; A.tout += amt; B.cash += amt; B.tin += amt; break; }
        case 'BUY': {
          const h = A.hold[t.symbol] || (A.hold[t.symbol] = { symbol: t.symbol, asset: t.asset || 'STOCK', fundTax: t.fundTax || 'NONE', qty: 0, cost: 0, lots: [] });
          if (t.fundTax && t.fundTax !== 'NONE') h.fundTax = t.fundTax;
          h.qty += qty; h.cost += amt;
          const ly = t.asset === 'FUND' ? lockYears(t.fundTax, +t.date.slice(0, 4)) : 0;
          h.lots.push({ date: t.date, qty, unlock: ly ? addYears(t.date, ly) : '' });
          C.cash -= amt; A.fees += fee;
          break;
        }
        case 'SELL': {
          const h = A.hold[t.symbol];
          const have = h ? h.qty : 0;
          if (!h || qty > have + EPS) {
            errors.push(`${t.date} ขาย ${t.symbol} ${r4(qty)} หน่วย แต่ใน "${(accById[t.account] || {}).name || t.account}" มีอยู่ ${r4(have)} หน่วย`);
            break;
          }
          const costOut = h.cost / h.qty * qty;
          const pl = amt - costOut;
          // ตัดล็อตแบบ FIFO เพื่อตรวจระยะถือครองกองลดหย่อน
          let left = qty, early = 0;
          while (left > EPS && h.lots.length) {
            const L = h.lots[0], use = Math.min(L.qty, left);
            if (L.unlock && L.unlock > t.date) early += use;
            L.qty -= use; left -= use; if (L.qty <= EPS) h.lots.shift();
          }
          if (early > EPS) r.warn = `ขายก่อนครบกำหนดถือครอง ${r4(early)} หน่วย อาจต้องคืนภาษีที่เคยลดหย่อน`;
          h.qty -= qty; h.cost -= costOut;
          if (h.qty < EPS) { h.qty = 0; h.cost = 0; h.lots = []; }
          C.cash += amt; A.fees += fee; A.realized += pl;
          r.realized = r2(pl);
          break;
        }
        case 'DIVIDEND': C.cash += amt; A.div += amt; break;
        case 'FEE': A.cash -= amt; A.fees += amt; break;
      }
      out.push(r);
    }

    const holdings = [];
    const accs = Object.values(S).map(s => {
      const meta = accById[s.id] || { id: s.id, name: '(ไม่พบบัญชี)', kind: 'BANK' };
      let mv = 0, cost = 0;
      const hs = Object.values(s.hold).filter(h => h.qty > EPS).map(h => {
        const p = prices[h.symbol] ? num(prices[h.symbol].price) : null;
        const avg = h.cost / h.qty;
        const value = (p != null && p > 0 ? p : avg) * h.qty;
        mv += value; cost += h.cost;
        const locked = h.lots.filter(l => l.unlock && l.unlock > asOf);
        const x = {
          account: s.id, accountName: meta.name, symbol: h.symbol, asset: h.asset, fundTax: h.fundTax,
          qty: h.qty, avg: r4(avg), cost: r2(h.cost), price: p, noPrice: !(p > 0), priceDate: prices[h.symbol] ? prices[h.symbol].date : '',
          value: r2(value), unrealized: r2(value - h.cost), pct: h.cost ? (value - h.cost) / h.cost * 100 : 0,
          lockedQty: r4(locked.reduce((a, l) => a + l.qty, 0)), nextUnlock: locked.length ? locked[0].unlock : ''
        };
        holdings.push(x); return x;
      });
      return {
        id: s.id, name: meta.name, kind: meta.kind,
        cash: r2(s.cash), marketValue: r2(mv), cost: r2(cost), total: r2(s.cash + mv),
        deposit: r2(s.deposit), withdraw: r2(s.withdraw), tin: r2(s.tin), tout: r2(s.tout),
        dividend: r2(s.div), fees: r2(s.fees), realized: r2(s.realized), unrealized: r2(mv - cost), holdings: hs
      };
    });
    holdings.sort((a, b) => b.value - a.value);
    const sum = (arr, k) => r2(arr.reduce((a, x) => a + x[k], 0));
    const by = asset => holdings.filter(h => h.asset === asset);
    const netInvested = r2(sum(accs, 'deposit') - sum(accs, 'withdraw'));
    const totalValue = sum(accs, 'total');
    const totals = {
      totalValue, netInvested, pl: r2(totalValue - netInvested),
      plPct: netInvested > 0 ? (totalValue - netInvested) / netInvested * 100 : 0,
      cash: sum(accs, 'cash'), marketValue: sum(accs, 'marketValue'), cost: sum(accs, 'cost'),
      stockValue: sum(by('STOCK'), 'value'), fundValue: sum(by('FUND'), 'value'),
      realized: sum(accs, 'realized'), unrealized: sum(accs, 'unrealized'), dividend: sum(accs, 'dividend'), fees: sum(accs, 'fees'),
      deposit: sum(accs, 'deposit'), withdraw: sum(accs, 'withdraw')
    };
    return { errors, accounts: accs, holdings, totals, txs: out };
  }

  /** ยอดซื้อกองลดหย่อนในปี ค.ศ. y → รหัสลดหย่อนในหน้าภาษี */
  function taxBuys(txs, y) {
    const o = {};
    (txs || []).forEach(t => {
      if (t.deleted || t.type !== 'BUY' || t.asset !== 'FUND' || +t.date.slice(0, 4) !== y) return;
      let code = t.fundTax;
      if (code === 'SSF' && y >= 2025) return; // SSF ไม่มีสิทธิลดหย่อนสำหรับการซื้อตั้งแต่ปี 2568
      if (code === 'RMF' || code === 'THAIESG' || code === 'SSF') o[code] = r2((o[code] || 0) + num(t.amount));
    });
    return o;
  }

  const api = { compute, taxBuys, lockYears, FUND_TAX_LABEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.InvCalc = api;
})(this);
