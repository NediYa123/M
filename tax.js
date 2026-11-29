/* คำนวณภาษีเงินได้บุคคลธรรมดา (ประมาณการ) — ใช้ได้ทั้งในเบราว์เซอร์และ Node สำหรับทดสอบ */
(function (root) {
  const BRACKETS = [
    [150000, 0], [300000, 0.05], [500000, 0.10], [750000, 0.15],
    [1000000, 0.20], [2000000, 0.25], [5000000, 0.30], [Infinity, 0.35]
  ];
  const INCOME_TYPES = {
    '40(1)': 'เงินเดือน ค่าจ้าง โบนัส',
    '40(2)': 'ค่านายหน้า ค่าธรรมเนียม รับจ้างทั่วไป',
    '40(3)': 'ค่าลิขสิทธิ์ goodwill',
    '40(4)': 'ดอกเบี้ย เงินปันผล',
    '40(5)': 'ค่าเช่าทรัพย์สิน',
    '40(6)': 'วิชาชีพอิสระ',
    '40(7)': 'รับเหมา (ออกวัสดุเอง)',
    '40(8)': 'ธุรกิจ การค้า อื่นๆ'
  };
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const num = n => Number(n) || 0;

  function progressive(net) {
    let prev = 0, tax = 0;
    const steps = [];
    for (const [top, rate] of BRACKETS) {
      if (net <= prev) break;
      const part = Math.min(net, top) - prev;
      const t = part * rate;
      steps.push({ from: prev, to: Math.min(net, top), rate, tax: r2(t) });
      tax += t; prev = top;
    }
    return { tax: r2(tax), steps };
  }

  // ค่าใช้จ่ายเหมาขายอสังหาริมทรัพย์ (พ.ร.ฎ. 165) ตามจำนวนปีที่ถือครอง — กรณีได้มาโดยมรดก/การให้ หัก 50%
  const LAND_RATES = [0.92, 0.84, 0.77, 0.71, 0.65, 0.60, 0.55, 0.50];
  function landExpenseRate(land) {
    land = land || {};
    if (land.acquired === 'มรดก/ให้') return 0.5;
    const y = Math.max(1, Math.round(num(land.years) || 1));
    return LAND_RATES[Math.min(y, 8) - 1];
  }
  /** ทางเลือกภาษีของรายรับแต่ละรายการ: 'รวม' | 'แยก' | 'ไม่ใช่เงินได้' */
  function incomeOption(i, overrides) {
    if (i.type === 'OTHER') return 'ไม่ใช่เงินได้';
    return (overrides && overrides[i.id]) || i.option || 'รวม';
  }

  function compute(input, dedTable, auto, business, appIncomes) {
    input = input || {}; auto = Object.assign({}, auto || {}); dedTable = dedTable || [];
    const exp = input.exp || {}, fam = input.family || {}, manual = input.manual || {};
    const inc = {}; let wht = 0;
    const separate = []; let land = { income: 0, expense: 0 };
    (input.incomes || []).forEach(i => { inc[i.type] = (inc[i.type] || 0) + num(i.amount); wht += num(i.withholding); });
    (appIncomes || []).forEach(i => {
      const opt = incomeOption(i, input.optOverride);
      if (opt === 'ไม่ใช่เงินได้') return;
      if (opt === 'แยก') { separate.push({ id: i.id, type: i.type, desc: i.description, amount: num(i.amount), wht: num(i.withholding) }); return; }
      if (i.type === 'LAND') {
        land.income += num(i.amount);
        land.expense += landExpenseRate(i.land) * num(i.amount);
        inc['40(8)'] = (inc['40(8)'] || 0) + num(i.amount);   // ขายอสังหาฯ เป็นเงินได้ 40(8)
      } else {
        inc[i.type] = (inc[i.type] || 0) + num(i.amount);
      }
      wht += num(i.withholding);
    });
    const I = t => inc[t] || 0;
    const totalIncome = Object.values(inc).reduce((a, b) => a + b, 0);

    // ---- หักค่าใช้จ่าย ----
    const e = {};
    e['40(1)+(2)'] = Math.min(0.5 * (I('40(1)') + I('40(2)')), 100000);
    e['40(3)'] = Math.min(0.5 * I('40(3)'), 100000);
    e['40(4)'] = 0;
    const m5 = exp['40(5)'] || {}; e['40(5)'] = m5.method === 'actual' ? num(m5.actual) : 0.3 * I('40(5)');
    const m6 = exp['40(6)'] || {}; e['40(6)'] = m6.method === 'actual' ? num(m6.actual) : (m6.method === '60' ? 0.6 : 0.3) * I('40(6)');
    const m7 = exp['40(7)'] || {}; e['40(7)'] = m7.method === 'actual' ? num(m7.actual) : 0.6 * I('40(7)');
    const m8 = exp['40(8)'] || {};
    const biz8 = I('40(8)') - land.income;            // 40(8) ส่วนธุรกิจ (ไม่รวมขายอสังหาฯ)
    e['40(8)'] = m8.method === 'actual'
      ? (m8.useApp === false ? 0 : num(business)) + num(m8.extra)
      : (m8.method === '40' ? 0.4 : 0.6) * biz8;
    // ไม่เกินเงินได้ของประเภทนั้น
    e['40(5)'] = Math.min(e['40(5)'], I('40(5)'));
    e['40(6)'] = Math.min(e['40(6)'], I('40(6)'));
    e['40(7)'] = Math.min(e['40(7)'], I('40(7)'));
    e['40(8)'] = Math.min(e['40(8)'], biz8);
    if (land.income) e['ขายอสังหาฯ (เหมาตามปีถือครอง)'] = Math.min(land.expense, land.income);
    Object.keys(e).forEach(k => e[k] = r2(e[k]));
    const totalExpense = r2(Object.values(e).reduce((a, b) => a + b, 0));
    const afterExpense = r2(Math.max(0, totalIncome - totalExpense));

    // ---- ลดหย่อนส่วนตัว/ครอบครัว ----
    const allow = [];
    if (totalIncome > 0) allow.push({ name: 'ส่วนตัว', amount: 60000 });
    if (fam.spouse) allow.push({ name: 'คู่สมรส (ไม่มีเงินได้)', amount: 60000 });
    if (num(fam.child30)) allow.push({ name: 'บุตร ' + num(fam.child30) + ' คน × 30,000', amount: 30000 * num(fam.child30) });
    if (num(fam.child60)) allow.push({ name: 'บุตรคนที่ 2+ เกิดตั้งแต่ 2561: ' + num(fam.child60) + ' คน × 60,000', amount: 60000 * num(fam.child60) });
    if (num(fam.parents)) allow.push({ name: 'บิดามารดา ' + num(fam.parents) + ' คน × 30,000', amount: 30000 * num(fam.parents) });
    if (num(fam.disabled)) allow.push({ name: 'อุปการะผู้พิการ ' + num(fam.disabled) + ' คน × 60,000', amount: 60000 * num(fam.disabled) });
    const totalAllow = allow.reduce((a, b) => a + b.amount, 0);

    // ---- ลดหย่อนตามรายการ (ยกเว้นเงินบริจาค) ----
    const items = []; const groupUsed = {};
    dedTable.forEach(d => {
      if (d.code === 'DONATE' || d.code === 'DONATE2') return;
      const fromApp = num(auto[d.code]), extra = num(manual[d.code]);
      const claimed = fromApp + extra;
      if (!claimed) return;
      let allowed = claimed;
      if (d.cap != null) allowed = Math.min(allowed, d.cap);
      if (d.pct != null) allowed = Math.min(allowed, d.pct * totalIncome);
      if (d.group && d.groupCap != null) {
        const left = Math.max(0, d.groupCap - (groupUsed[d.group] || 0));
        allowed = Math.min(allowed, left);
        groupUsed[d.group] = (groupUsed[d.group] || 0) + allowed;
      }
      items.push({ code: d.code, name: d.name, fromApp, extra, claimed: r2(claimed), allowed: r2(allowed) });
    });
    const totalItems = r2(items.reduce((a, b) => a + b.allowed, 0));

    // ---- เงินบริจาค ----
    const beforeDonate = r2(Math.max(0, afterExpense - totalAllow - totalItems));
    const d2c = num(auto.DONATE2) + num(manual.DONATE2);
    const donate2 = r2(Math.min(2 * d2c, 0.1 * beforeDonate));
    const afterD2 = beforeDonate - donate2;
    const d1c = num(auto.DONATE) + num(manual.DONATE);
    const donate1 = r2(Math.min(d1c, 0.1 * afterD2));
    const net = r2(Math.max(0, afterD2 - donate1));

    // ---- ภาษี ----
    const prog = progressive(net);
    const otherIncome = totalIncome - I('40(1)');
    let minTax = 0, method = 'ขั้นบันได', tax = prog.tax;
    if (otherIncome >= 120000) {
      minTax = r2(otherIncome * 0.005);
      if (minTax > 5000 && minTax > prog.tax) { tax = minTax; method = 'เงินได้ทั้งหมด × 0.5%'; }
    }
    const payable = r2(tax - wht);

    const sepTotal = r2(separate.reduce((a, b) => a + b.amount, 0));
    const sepTax = r2(separate.reduce((a, b) => a + b.wht, 0));
    return {
      separate, sepTotal, sepTax, land,
      inc, totalIncome: r2(totalIncome), expense: e, totalExpense, afterExpense,
      allow, totalAllow, items, totalItems, beforeDonate,
      donate: { edu: { claimed: d2c, allowed: donate2 }, general: { claimed: d1c, allowed: donate1 } },
      net, progressive: prog, otherIncome: r2(otherIncome), minTax, method, tax: r2(tax), wht: r2(wht), payable,
      effectiveRate: totalIncome ? r2(tax / totalIncome * 100) : 0,
      marginalRate: (prog.steps.length ? prog.steps[prog.steps.length - 1].rate : 0)
    };
  }

  const api = { compute, progressive, landExpenseRate, incomeOption, BRACKETS, INCOME_TYPES, LAND_RATES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TaxCalc = api;
})(this);
