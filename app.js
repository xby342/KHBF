(() => {
'use strict';

const STORE = 'visit-tracker.records.v1';
const SYNC_KEY = STORE + '.sync';
const STAGES = ['初步接触', '需求确认', '方案报价', '商务谈判', '赢单', '流失'];
const STAGE_COLOR = {
  '初步接触': '#8b9dc3', '需求确认': '#4f9cf5', '方案报价': '#7c5cff',
  '商务谈判': '#f59e0b', '赢单': '#16a34a', '流失': '#ef4444'
};
const TYPES = ['上门拜访', '电话沟通', '视频会议', '商务宴请', '展会/活动'];
const TYPE_COLOR = ['#4f6df5', '#22c1c3', '#7c5cff', '#f59e0b', '#ec4899'];
const CLOSED = ['赢单', '流失'];

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => ymd(new Date());
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
const num = v => (Number.isFinite(+v) ? +v : 0);
const money = v => (v >= 1000 ? (v / 1000).toFixed(2).replace(/\.?0+$/, '') + '千万' : (Math.round(v * 10) / 10) + '万');

let records = load();
let tombstones = loadJson(STORE + '.tomb', []);
let syncCfg = loadJson(SYNC_KEY, null);
const syncState = { status: 'off', last: 0, msg: '' };
let syncing = false, syncAgain = false, syncTimer = null, pushTimer = null;
const filters = { range: '30', owner: '', stage: '', type: '', q: '' };
let sort = { k: 'date', dir: -1 };
let metric = 'count';
let gran = 'auto';
let editingId = null;

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch { return []; }
}
function loadJson(k, d) {
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
}
function persist() {
  localStorage.setItem(STORE, JSON.stringify(records));
  localStorage.setItem(STORE + '.tomb', JSON.stringify(tombstones));
}
function save() { persist(); scheduleSync(); }
const tombstone = id => tombstones.push({ id, deleted: true, updatedAt: Date.now() });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function sampleData() {
  const owners = ['张伟', '李娜', '王磊', '赵敏'];
  const companies = [
    ['华创科技', '互联网'], ['恒信制造', '制造业'], ['远航物流', '物流'], ['明德教育', '教育'],
    ['安泰医疗', '医疗'], ['天成地产', '房地产'], ['瑞丰金融', '金融'], ['蓝海零售', '零售'],
    ['启明能源', '能源'], ['鼎盛汽车', '制造业'], ['云帆软件', '互联网'], ['嘉禾食品', '零售'],
    ['新锐传媒', '互联网'], ['广厦建设', '房地产'], ['康宁药业', '医疗'], ['金桥银行', '金融']
  ];
  const contacts = ['王总监', '李经理', '陈总', '刘主任', '周总', '吴经理', '郑总监', '孙总'];
  const notes = ['确认了采购预算和时间表', '客户对报价有疑虑，需要调整方案', '介绍了产品核心功能，反馈积极', '需要引入技术负责人参与评审', '竞品也在接触，需加快节奏', '已发送合同草案，等待法务审核', '参观了现场，了解了业务流程', '约定下周安排产品演示'];
  let seed = 20260101;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const out = [];
  const t = new Date();
  companies.forEach(([company, industry], ci) => {
    const owner = owners[ci % owners.length];
    const visits = 2 + Math.floor(rnd() * 5);
    const amount = Math.round((10 + rnd() * 190) * 10) / 10;
    const startAgo = 85 - Math.floor(rnd() * 30);
    const finalStage = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5][Math.floor(rnd() * 10)];
    for (let i = 0; i < visits; i++) {
      const ago = Math.max(0, Math.round(startAgo - (startAgo / visits) * i - rnd() * 6));
      const stageIdx = i === visits - 1 ? finalStage : Math.min(finalStage, Math.floor((i / visits) * 4));
      const date = ymd(addDays(t, -ago));
      const stage = STAGES[stageIdx > 3 && i < visits - 1 ? 3 : stageIdx];
      out.push({
        id: uid(), updatedAt: Date.now(), sample: true, date, owner, company, industry, contact: pick(contacts),
        type: pick(TYPES), stage, amount: Math.round(amount * (0.6 + i * 0.1) * 10) / 10,
        nextDate: CLOSED.includes(stage) ? '' : ymd(addDays(parse(date), 5 + Math.floor(rnd() * 14))),
        notes: pick(notes)
      });
    }
  });
  return out;
}

function inRange(date) {
  if (filters.range === 'all') return true;
  const start = ymd(addDays(new Date(), -(+filters.range - 1)));
  return date >= start && date <= today();
}

function matches(r, skip = {}) {
  if (!inRange(r.date)) return false;
  if (!skip.owner && filters.owner && r.owner !== filters.owner) return false;
  if (!skip.stage && filters.stage && r.stage !== filters.stage) return false;
  if (!skip.type && filters.type && r.type !== filters.type) return false;
  if (filters.q) {
    const q = filters.q.toLowerCase();
    if (![r.company, r.contact, r.notes, r.owner, r.industry].some(x => (x || '').toLowerCase().includes(q))) return false;
  }
  return true;
}

function latestPerCustomer(list) {
  const m = new Map();
  [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).forEach(r => m.set(r.company, r));
  return [...m.values()];
}

function groupBy(list, key) {
  const m = new Map();
  list.forEach(r => { const k = r[key] || '未填写'; (m.get(k) || m.set(k, []).get(k)).push(r); });
  return m;
}

function tooltip(html) { return `data-tip="${esc(html)}"`; }

function render() {
  const list = records.filter(r => matches(r));
  renderKpis(list);
  renderTrend(list);
  renderType(records.filter(r => matches(r, { type: 1 })));
  renderStage(records.filter(r => matches(r, { stage: 1 })));
  renderIndustry(list);
  renderOwner(records.filter(r => matches(r, { owner: 1 })));
  renderFollowups(list);
  renderTable(list);
  syncOptions();
}

function renderKpis(list) {
  const customers = latestPerCustomer(list);
  const open = customers.filter(r => !CLOSED.includes(r.stage));
  const won = customers.filter(r => r.stage === '赢单');
  const lost = customers.filter(r => r.stage === '流失');
  const winRate = won.length + lost.length ? Math.round(won.length / (won.length + lost.length) * 100) : null;
  const pipeline = open.reduce((s, r) => s + num(r.amount), 0);
  const wonAmt = won.reduce((s, r) => s + num(r.amount), 0);
  const due = open.filter(r => r.nextDate && r.nextDate <= ymd(addDays(new Date(), 7)));
  const overdue = open.filter(r => r.nextDate && r.nextDate < today());

  let delta = '';
  if (filters.range !== 'all') {
    const n = +filters.range;
    const ps = ymd(addDays(new Date(), -(2 * n - 1))), pe = ymd(addDays(new Date(), -n));
    const prev = records.filter(r => r.date >= ps && r.date <= pe && matches({ ...r, date: today() }));
    if (prev.length) {
      const d = Math.round((list.length - prev.length) / prev.length * 100);
      delta = `<span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}%</span> 较上一周期`;
    }
  }
  const cards = [
    ['拜访次数', list.length, '次', delta || `${new Set(list.map(r => r.owner)).size} 位销售参与`, '#4f6df5'],
    ['覆盖客户', customers.length, '家', `平均每家 ${customers.length ? (list.length / customers.length).toFixed(1) : 0} 次`, '#22c1c3'],
    ['跟进中商机', money(pipeline), '', `${open.length} 家客户在推进`, '#7c5cff'],
    ['赢单金额', money(wonAmt), '', `${won.length} 家已成交`, '#16a34a'],
    ['赢单率', winRate === null ? '--' : winRate, winRate === null ? '' : '%', `赢 ${won.length} / 流失 ${lost.length}`, '#f59e0b'],
    ['7天内待跟进', due.length, '家', overdue.length ? `<span class="down">其中 ${overdue.length} 家已逾期</span>` : '暂无逾期', overdue.length ? '#ef4444' : '#8b9dc3']
  ];
  $('#kpis').innerHTML = cards.map(([l, v, u, s, c]) =>
    `<div class="kpi" style="--c:${c}"><div class="l">${l}</div><div class="v">${v}<small>${u}</small></div><div class="s">${s}</div></div>`).join('');
}

function bucketKey(dateStr, g) {
  const d = parse(dateStr);
  if (g === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  if (g === 'week') { const w = addDays(d, -((d.getDay() + 6) % 7)); return ymd(w); }
  return dateStr;
}

function renderTrend(list) {
  const el = $('#chartTrend');
  if (!list.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const dates = list.map(r => r.date).sort();
  const start = filters.range === 'all' ? dates[0] : ymd(addDays(new Date(), -(+filters.range - 1)));
  const end = filters.range === 'all' ? today() : today();
  const span = diffDays(end, start) + 1;
  const g = gran === 'auto' ? (span <= 45 ? 'day' : span <= 200 ? 'week' : 'month') : gran;

  const buckets = new Map();
  let cur = parse(start);
  const endD = parse(end);
  while (cur <= endD) { buckets.set(bucketKey(ymd(cur), g), { count: 0, amount: 0 }); cur = addDays(cur, 1); }
  list.forEach(r => {
    const b = buckets.get(bucketKey(r.date, g));
    if (b) { b.count++; b.amount += num(r.amount); }
  });
  const data = [...buckets.entries()];
  const vals = data.map(([, b]) => b[metric]);
  const max = niceMax(Math.max(...vals, 1));
  const W = 760, H = 270, L = 46, R = 12, T = 14, B = 34;
  const iw = W - L - R, ih = H - T - B;
  const bw = iw / data.length;
  const barW = Math.max(2, Math.min(34, bw * 0.68));
  const label = metric === 'count' ? '次' : '万';
  const gName = { day: '日', week: '周', month: '月' }[g];

  let s = `<svg viewBox="0 0 ${W} ${H}"><g class="axis">`;
  for (let i = 0; i <= 4; i++) {
    const y = T + ih - (ih * i) / 4;
    s += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmtAxis(max * i / 4)}</text>`;
  }
  const every = Math.ceil(data.length / 12);
  data.forEach(([k], i) => {
    if (i % every) return;
    const x = L + bw * i + bw / 2;
    const txt = g === 'month' ? k.slice(2) : k.slice(5);
    s += `<text x="${x}" y="${H - 12}" text-anchor="middle">${g === 'week' ? txt + '起' : txt}</text>`;
  });
  s += '</g>';
  data.forEach(([k, b], i) => {
    const v = b[metric];
    const h = (v / max) * ih;
    const x = L + bw * i + (bw - barW) / 2;
    const tip = `${g === 'week' ? k + ' 起的一周' : k}\n拜访 ${b.count} 次\n预计金额 ${Math.round(b.amount * 10) / 10} 万`;
    s += `<rect class="bar" ${tooltip(tip)} x="${x}" y="${T + ih - h}" width="${barW}" height="${Math.max(h, v ? 2 : 0)}" rx="${Math.min(4, barW / 2)}" fill="url(#gt)" style="animation-delay:${Math.min(i * 12, 400)}ms"/>`;
  });
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const ay = T + ih - (avg / max) * ih;
  s += `<line x1="${L}" x2="${W - R}" y1="${ay}" y2="${ay}" stroke="#f59e0b" stroke-dasharray="5 4"/><text x="${W - R}" y="${ay - 5}" text-anchor="end" font-size="11" fill="#f59e0b">每${gName}平均 ${avg.toFixed(1)}${label}</text>`;
  s += `<defs><linearGradient id="gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#4f6df5"/></linearGradient></defs></svg>`;
  el.innerHTML = s;
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 8 ? 8 : 10) * p;
}
function fmtAxis(v) { return v >= 1000 ? (v / 1000) + 'k' : (Math.round(v * 10) / 10).toString(); }

function renderType(list) {
  const el = $('#chartType');
  const counts = TYPES.map((t, i) => ({ name: t, v: list.filter(r => r.type === t).length, c: TYPE_COLOR[i] })).filter(x => x.v);
  const total = counts.reduce((s, x) => s + x.v, 0);
  if (!total) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const R = 60, C = 2 * Math.PI * R;
  let off = 0, arcs = '';
  counts.forEach((x, i) => {
    const len = (x.v / total) * C;
    const dim = filters.type && filters.type !== x.name;
    arcs += `<circle class="seg-arc" data-filter="type" data-val="${esc(x.name)}" ${tooltip(`${x.name}\n${x.v} 次 · ${Math.round(x.v / total * 100)}%`)} cx="90" cy="90" r="${R}" fill="none" stroke="${x.c}" stroke-width="26" stroke-dasharray="${len - 1.5} ${C - len + 1.5}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)" opacity="${dim ? .25 : 1}" style="animation-delay:${i * 80}ms"/>`;
    off += len;
  });
  el.innerHTML = `<div class="donut-wrap"><svg viewBox="0 0 180 180">${arcs}<text x="90" y="88" text-anchor="middle" font-size="26" font-weight="700" fill="#1c2333">${total}</text><text x="90" y="106" text-anchor="middle" font-size="11" fill="#7a8399">次拜访</text></svg>
  <div class="legend">${counts.map(x => `<div data-filter="type" data-val="${esc(x.name)}" class="${filters.type && filters.type !== x.name ? 'dim' : ''}"><i style="background:${x.c}"></i>${x.name}<b>${x.v}</b></div>`).join('')}</div></div>`;
}

function renderStage(list) {
  const el = $('#chartStage');
  const customers = latestPerCustomer(list);
  if (!customers.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const rows = STAGES.map(s => {
    const cs = customers.filter(r => r.stage === s);
    return { s, n: cs.length, amt: cs.reduce((a, r) => a + num(r.amount), 0) };
  });
  const max = Math.max(...rows.map(r => r.n), 1);
  const W = 460, rowH = 36, L = 74, R = 70;
  let svg = `<svg viewBox="0 0 ${W} ${rows.length * rowH + 6}">`;
  rows.forEach((r, i) => {
    const y = i * rowH + 4;
    const w = Math.max((r.n / max) * (W - L - R), r.n ? 4 : 0);
    const dim = filters.stage && filters.stage !== r.s;
    svg += `<g class="click" data-filter="stage" data-val="${r.s}" opacity="${dim ? .3 : 1}" ${tooltip(`${r.s}\n${r.n} 家客户\n预计金额 ${Math.round(r.amt * 10) / 10} 万`)}>
      <rect x="0" y="${y - 2}" width="${W}" height="${rowH - 4}" fill="transparent"/>
      <text x="0" y="${y + 18}" font-size="12.5" fill="#1c2333">${r.s}</text>
      <rect class="hbar hl" x="${L}" y="${y + 4}" width="${w}" height="20" rx="6" fill="${STAGE_COLOR[r.s]}" style="animation-delay:${i * 60}ms"/>
      <text x="${L + w + 8}" y="${y + 19}" font-size="12" fill="#7a8399">${r.n} 家 · ${money(r.amt)}</text></g>`;
  });
  el.innerHTML = svg + '</svg>';
}

function renderIndustry(list) {
  const el = $('#chartIndustry');
  const g = [...groupBy(list, 'industry')].map(([k, rs]) => ({ k, n: rs.length, amt: latestPerCustomer(rs).reduce((s, r) => s + num(r.amount), 0) })).sort((a, b) => b.n - a.n).slice(0, 8);
  if (!g.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const max = Math.max(...g.map(x => x.n));
  el.innerHTML = `<div class="rank">${g.map(x => `<div class="rank-row" style="cursor:default" ${tooltip(`${x.k}\n拜访 ${x.n} 次\n客户预计金额 ${Math.round(x.amt * 10) / 10} 万`)}><div class="n">${esc(x.k)}</div><div class="t"><span style="width:${x.n / max * 100}%"></span></div><div class="m">${x.n} 次 · ${money(x.amt)}</div></div>`).join('')}</div>`;
}

function renderOwner(list) {
  const el = $('#chartOwner');
  const g = [...groupBy(list, 'owner')].map(([k, rs]) => {
    const cs = latestPerCustomer(rs);
    return { k, n: rs.length, cust: cs.length, won: cs.filter(r => r.stage === '赢单').reduce((s, r) => s + num(r.amount), 0) };
  }).sort((a, b) => b.n - a.n);
  if (!g.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const max = Math.max(...g.map(x => x.n));
  el.innerHTML = `<div class="rank">${g.map(x => `<div class="rank-row ${filters.owner && filters.owner !== x.k ? 'dim' : ''}" data-filter="owner" data-val="${esc(x.k)}" ${tooltip(`${x.k}\n拜访 ${x.n} 次 · ${x.cust} 家客户\n赢单 ${Math.round(x.won * 10) / 10} 万`)}><div class="n">${esc(x.k)}</div><div class="t"><span style="width:${x.n / max * 100}%"></span></div><div class="m">${x.n} 次 · 赢单 ${money(x.won)}</div></div>`).join('')}</div>`;
}

function renderFollowups(list) {
  const el = $('#followups');
  const items = latestPerCustomer(list).filter(r => !CLOSED.includes(r.stage) && r.nextDate).sort((a, b) => a.nextDate.localeCompare(b.nextDate)).slice(0, 24);
  if (!items.length) { el.innerHTML = '<div class="nodata" style="grid-column:1/-1;height:80px">暂无待跟进客户</div>'; return; }
  el.innerHTML = items.map(r => {
    const d = diffDays(r.nextDate, today());
    const [txt, c] = d < 0 ? [`逾期 ${-d} 天`, '#ef4444'] : d === 0 ? ['今天', '#f59e0b'] : d <= 3 ? [`${d} 天后`, '#f59e0b'] : [`${d} 天后`, '#4f6df5'];
    return `<div class="fu" style="--c:${c}" data-edit="${r.id}"><div class="a"><span>${esc(r.company)}</span><span class="tag">${txt}</span></div><div class="b">${r.nextDate} · ${esc(r.owner)} · ${r.stage} · ${money(num(r.amount))}</div></div>`;
  }).join('');
}

function renderTable(list) {
  const k = sort.k;
  const rows = [...list].sort((a, b) => {
    const x = k === 'amount' ? num(a[k]) : (a[k] || ''), y = k === 'amount' ? num(b[k]) : (b[k] || '');
    return (x > y ? 1 : x < y ? -1 : 0) * sort.dir || b.date.localeCompare(a.date);
  });
  $('#rowCount').textContent = `共 ${rows.length} 条`;
  $('#empty').hidden = rows.length > 0;
  $('#table tbody').innerHTML = rows.map(r => {
    const over = r.nextDate && !CLOSED.includes(r.stage) && r.nextDate < today();
    return `<tr data-edit="${r.id}"><td>${r.date}</td><td><b>${esc(r.company)}</b></td><td>${esc(r.contact)}</td><td>${esc(r.industry)}</td><td>${esc(r.type)}</td>
    <td><span class="pill" style="--c:${STAGE_COLOR[r.stage] || '#888'}">${esc(r.stage)}</span></td><td class="r">${num(r.amount)}</td>
    <td class="${over ? 'overdue' : ''}">${r.nextDate || '-'}${over ? ' (逾期)' : ''}</td><td>${esc(r.owner)}</td><td class="notes" title="${esc(r.notes)}">${esc(r.notes)}</td></tr>`;
  }).join('');
  document.querySelectorAll('#table th[data-k]').forEach(th => {
    th.querySelector('.arr')?.remove();
    if (th.dataset.k === sort.k) th.insertAdjacentHTML('beforeend', `<span class="arr">${sort.dir > 0 ? '▲' : '▼'}</span>`);
  });
}

function fillSelect(sel, values, all) {
  const cur = sel.value;
  sel.innerHTML = `<option value="">${all}</option>` + values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  sel.value = values.includes(cur) ? cur : '';
}
function syncOptions() {
  fillSelect($('#fOwner'), [...new Set(records.map(r => r.owner).filter(Boolean))].sort(), '全部销售');
  $('#fOwner').value = filters.owner;
  $('#fStage').value = filters.stage;
  $('#fType').value = filters.type;
  const dl = (id, vals) => $(id).innerHTML = [...new Set(vals.filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
  dl('#ownerList', records.map(r => r.owner));
  dl('#companyList', records.map(r => r.company));
  dl('#industryList', records.map(r => r.industry));
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2200);
}

function openDialog(id) {
  editingId = id || null;
  const f = $('#form');
  const r = id ? records.find(x => x.id === id) : { date: today(), owner: filters.owner || '', type: TYPES[0], stage: STAGES[0], amount: 0 };
  $('#dlgTitle').textContent = id ? '编辑拜访记录' : '新增拜访记录';
  $('#btnDelete').hidden = !id;
  ['date', 'owner', 'company', 'contact', 'industry', 'type', 'stage', 'amount', 'nextDate', 'notes'].forEach(k => f.elements[k].value = r[k] ?? '');
  $('#dlg').showModal();
}

function csvEscape(v) { v = String(v ?? ''); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }
const CSV_COLS = [['date', '拜访日期'], ['company', '客户公司'], ['contact', '联系人'], ['industry', '行业'], ['type', '拜访方式'], ['stage', '客户阶段'], ['amount', '预计金额(万)'], ['nextDate', '下次跟进'], ['owner', '销售'], ['notes', '备注']];

const sortedForExport = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || a.company.localeCompare(b.company));
const cell = (r, k) => (k === 'amount' ? num(r[k]) : r[k] ?? '');

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function exportCsv(list) {
  const rows = [CSV_COLS.map(c => c[1]).join(',')].concat(list.map(r => CSV_COLS.map(([k]) => csvEscape(cell(r, k))).join(',')));
  download(new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }), `客户拜访记录-${today()}.csv`);
}

function exportJson(list) {
  download(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }), `客户拜访记录-${today()}.json`);
}

async function copyTable(list) {
  const text = [CSV_COLS.map(c => c[1]).join('\t')].concat(list.map(r => CSV_COLS.map(([k]) => String(cell(r, k)).replace(/[\t\r\n]+/g, ' ')).join('\t'))).join('\n');
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
}

const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  files.forEach(([name, text]) => {
    const nm = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nm.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nm);
    offset += 30 + nm.length + data.length;
  });
  const cdSize = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function exportXlsx(list) {
  const colLetter = i => String.fromCharCode(65 + i);
  const widths = [12, 16, 10, 10, 11, 10, 14, 12, 8, 40];
  const xmlEsc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const str = (ref, v, st) => `<c r="${ref}" t="inlineStr"${st ? ` s="${st}"` : ''}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  let rows = `<row r="1">${CSV_COLS.map(([, n], i) => str(colLetter(i) + 1, n, 1)).join('')}</row>`;
  list.forEach((r, ri) => {
    const rn = ri + 2;
    rows += `<row r="${rn}">${CSV_COLS.map(([k], i) => {
      const ref = colLetter(i) + rn, v = cell(r, k);
      return k === 'amount' ? `<c r="${ref}"><v>${v}</v></c>` : str(ref, v);
    }).join('')}</row>`;
  });
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData><autoFilter ref="A1:${colLetter(CSV_COLS.length - 1)}${list.length + 1}"/></worksheet>`;
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="拜访记录" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4F6DF5"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', sheet]
  ];
  download(zipStore(files), `客户拜访记录-${today()}.xlsx`);
}

function openExport() {
  $('#cntFiltered').textContent = `（${records.filter(r => matches(r)).length} 条）`;
  $('#cntAll').textContent = `（${records.length} 条）`;
  $('#dlgExport').showModal();
}

async function doExport(e) {
  const f = e.target.elements;
  const list = sortedForExport(f.scope.value === 'all' ? records : records.filter(r => matches(r)));
  if (!list.length) { e.preventDefault(); toast('没有可导出的记录'); return; }
  const fmt = f.fmt.value;
  if (fmt === 'xlsx') exportXlsx(list);
  else if (fmt === 'csv') exportCsv(list);
  else if (fmt === 'json') exportJson(list);
  else { await copyTable(list); toast(`已复制 ${list.length} 条记录，可直接粘贴`); return; }
  toast(`已导出 ${list.length} 条记录`);
}

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

function importFile(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      let items;
      if (file.name.endsWith('.json')) items = JSON.parse(rd.result);
      else {
        const [head, ...body] = parseCsv(rd.result);
        const map = Object.fromEntries(CSV_COLS.map(([k, n]) => [n, k]));
        items = body.map(cols => Object.fromEntries(head.map((h, i) => [map[h.trim()] || h.trim(), cols[i]])));
      }
      const valid = items.filter(r => r.date && r.company).map(r => ({
        id: uid(), updatedAt: Date.now(), date: r.date, company: r.company, contact: r.contact || '', industry: r.industry || '',
        type: TYPES.includes(r.type) ? r.type : r.type || TYPES[0], stage: r.stage || STAGES[0], amount: num(r.amount),
        nextDate: r.nextDate || '', owner: r.owner || '未指定', notes: r.notes || ''
      }));
      records = records.concat(valid); save(); render();
      toast(`已导入 ${valid.length} 条记录`);
    } catch (e) { toast('导入失败：文件格式不正确'); }
  };
  rd.readAsText(file);
}

function setFilter(k, v) {
  filters[k] = filters[k] === v ? '' : v;
  render();
}

function init() {
  $('#fStage').innerHTML = '<option value="">全部阶段</option>' + STAGES.map(s => `<option>${s}</option>`).join('');
  $('#fType').innerHTML = '<option value="">全部拜访方式</option>' + TYPES.map(s => `<option>${s}</option>`).join('');
  $('#form').elements.type.innerHTML = TYPES.map(s => `<option>${s}</option>`).join('');
  $('#form').elements.stage.innerHTML = STAGES.map(s => `<option>${s}</option>`).join('');

  const seg = (id, cb) => $(id).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    cb(b.dataset.v); render();
  });
  seg('#rangeSeg', v => filters.range = v);
  seg('#metricSeg', v => metric = v);
  seg('#granSeg', v => gran = v);

  $('#fOwner').onchange = e => { filters.owner = e.target.value; render(); };
  $('#fStage').onchange = e => { filters.stage = e.target.value; render(); };
  $('#fType').onchange = e => { filters.type = e.target.value; render(); };
  $('#fQuery').oninput = e => { filters.q = e.target.value.trim(); render(); };
  $('#btnReset').onclick = () => {
    Object.assign(filters, { owner: '', stage: '', type: '', q: '', range: '30' });
    $('#fQuery').value = '';
    $('#rangeSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === '30'));
    render();
  };

  document.addEventListener('click', e => {
    const f = e.target.closest('[data-filter]');
    if (f) return setFilter(f.dataset.filter, f.dataset.val);
    const ed = e.target.closest('[data-edit]');
    if (ed) openDialog(ed.dataset.edit);
  });
  $('#table thead').addEventListener('click', e => {
    const th = e.target.closest('th[data-k]'); if (!th) return;
    sort = { k: th.dataset.k, dir: sort.k === th.dataset.k ? -sort.dir : -1 };
    render();
  });

  const tip = $('#tip');
  document.addEventListener('mouseover', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false;
  });
  document.addEventListener('mousemove', e => {
    if (tip.hidden) return;
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
    tip.style.left = x + 'px'; tip.style.top = (e.clientY + 16) + 'px';
  });

  $('#btnAdd').onclick = () => openDialog();
  $('#btnCancel').onclick = () => $('#dlg').close();
  $('#btnDelete').onclick = () => {
    if (!confirm('确定删除这条拜访记录吗？')) return;
    tombstone(editingId); records = records.filter(r => r.id !== editingId); save(); $('#dlg').close(); render(); toast('已删除');
  };
  $('#form').addEventListener('submit', e => {
    const f = e.target.elements;
    const rec = { id: editingId || uid(), updatedAt: Date.now() };
    ['date', 'owner', 'company', 'contact', 'industry', 'type', 'stage', 'nextDate', 'notes'].forEach(k => rec[k] = f[k].value.trim());
    rec.amount = num(f.amount.value);
    if (editingId) records = records.map(r => r.id === editingId ? rec : r); else records.push(rec);
    save(); render(); toast(editingId ? '已更新' : '已添加');
  });

  $('#btnSample').onclick = () => {
    if (records.length && !confirm('将追加示例数据到现有记录，继续吗？') ) return;
    if (syncCfg && !confirm('同步已开启，示例数据也会同步到其他设备，确定吗？')) return;
    records = records.concat(sampleData()); save(); render(); toast('已载入示例数据');
  };
  $('#btnClear').onclick = () => {
    if (!records.length || !confirm('将清空全部拜访记录，此操作不可恢复，确定吗？')) return;
    records.forEach(r => tombstone(r.id)); records = []; save(); render(); toast('已清空');
  };
  $('#btnExport').onclick = () => records.length ? openExport() : toast('暂无数据可导出');
  $('#btnExportCancel').onclick = () => $('#dlgExport').close();
  $('#exportForm').addEventListener('submit', doExport);
  $('#btnImport').onclick = () => $('#fileInput').click();
  $('#fileInput').onchange = e => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; };

  const joined = readJoinLink();
  if (!records.length && !tombstones.length && !localStorage.getItem(STORE + '.seen') && !joined && !syncCfg) {
    records = sampleData(); persist();
  }
  localStorage.setItem(STORE + '.seen', '1');
  render();
  initSync(joined);
}

const hhmm = t => `${pad(new Date(t).getHours())}:${pad(new Date(t).getMinutes())}`;

function setSync(status, msg = '') {
  syncState.status = status; syncState.msg = msg;
  const labels = { off: '未同步', syncing: '同步中…', ok: `已同步 ${syncState.last ? hhmm(syncState.last) : ''}`, offline: '离线·本地已保存', auth: '密钥错误', error: '同步失败' };
  const b = $('#btnSync'); b.dataset.s = status; $('#syncLabel').textContent = labels[status];
  const el = $('#syncStatus');
  if (el) {
    el.classList.toggle('err', status === 'auth' || status === 'error');
    el.textContent = !syncCfg ? '' : status === 'ok' ? `已连接空间「${syncCfg.space}」，最近同步 ${hhmm(syncState.last)}` : msg || labels[status];
  }
}

function applyRemote(list) {
  const map = new Map();
  records.forEach(r => map.set(r.id, r));
  tombstones.forEach(t => map.set(t.id, t));
  let changed = false;
  list.forEach(r => {
    const cur = map.get(r.id);
    if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) { map.set(r.id, r); changed = true; }
  });
  if (changed) {
    const all = [...map.values()];
    records = all.filter(r => !r.deleted);
    tombstones = all.filter(r => r.deleted);
  }
  return changed;
}

function scheduleSync() {
  if (!syncCfg) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(), 600);
}

async function syncNow() {
  if (!syncCfg) return;
  if (syncing) { syncAgain = true; return; }
  if (location.protocol === 'file:') { setSync('error', '请通过服务器网址访问本页面，才能使用多端同步'); return; }
  syncing = true; setSync('syncing');
  const t0 = Date.now();
  try {
    const push = [...records, ...tombstones].filter(r => (r.updatedAt || 0) >= (syncCfg.lastPush || 0)).map(({ sample, ...r }) => r);
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Space': syncCfg.space, 'X-Key': syncCfg.key },
      body: JSON.stringify({ records: push, since: syncCfg.since || 0 })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { setSync('auth', data.error || '密钥不正确'); return; }
    if (!res.ok) { setSync('error', data.error || `服务器返回 ${res.status}`); return; }
    const changed = applyRemote(data.records || []);
    syncCfg.since = data.cursor; syncCfg.lastPush = t0;
    localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg));
    persist();
    syncState.last = Date.now();
    setSync('ok');
    if (changed) render();
  } catch (e) {
    setSync(navigator.onLine === false ? 'offline' : 'error', navigator.onLine === false ? '当前离线，联网后将自动同步' : '无法连接服务器：' + e.message);
  } finally {
    syncing = false;
    if (syncAgain) { syncAgain = false; syncNow(); }
  }
}

function startPolling() {
  clearInterval(syncTimer);
  if (!syncCfg) return;
  syncTimer = setInterval(() => { if (!document.hidden) syncNow(); }, 12000);
}

function enableSync(cfg) {
  const hadSamples = records.some(r => r.sample);
  records = records.filter(r => !r.sample);
  syncCfg = { space: cfg.space, key: cfg.key, since: 0, lastPush: 0 };
  localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg));
  persist(); render(); startPolling();
  if (hadSamples) toast('已移除本机示例数据，避免污染同步空间');
  return syncNow();
}

function disableSync() {
  syncCfg = null; clearInterval(syncTimer);
  localStorage.removeItem(SYNC_KEY);
  setSync('off'); refreshSyncDialog();
}

function readJoinLink() {
  if (!location.hash.startsWith('#join=')) return null;
  try {
    const cfg = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(6)))));
    history.replaceState(null, '', location.pathname + location.search);
    return cfg.s && cfg.k ? { space: cfg.s, key: cfg.k } : null;
  } catch { return null; }
}

function pairLink() {
  if (location.protocol === 'file:') return null;
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ s: syncCfg.space, k: syncCfg.key }))));
  return location.origin + location.pathname + '#join=' + payload;
}

function refreshSyncDialog() {
  const f = $('#syncForm').elements, on = !!syncCfg;
  if (on) { f.space.value = syncCfg.space; f.key.value = syncCfg.key; }
  $('#btnSyncOff').hidden = $('#btnSyncNow').hidden = $('#btnPair').hidden = !on;
  $('#btnSyncOn').textContent = on ? '保存并同步' : '开启同步';
  setSync(syncState.status, syncState.msg);
}

function initSync(joined) {
  $('#btnSync').onclick = () => { refreshSyncDialog(); $('#dlgSync').showModal(); };
  $('#btnSyncCancel').onclick = () => $('#dlgSync').close();
  $('#btnSyncNow').onclick = () => { syncCfg.lastPush = 0; syncCfg.since = 0; syncNow(); };
  $('#btnSyncOff').onclick = () => { if (confirm('关闭同步后，本机数据会保留，但不再与其他设备同步。确定吗？')) disableSync(); };
  $('#btnPair').onclick = async () => {
    const link = pairLink();
    if (!link) return toast('请通过服务器网址（而不是本地文件）打开页面后再生成');
    try { await navigator.clipboard.writeText(link); } catch { prompt('复制下面的链接，在手机浏览器中打开：', link); return; }
    toast('配对链接已复制，在手机浏览器打开即可（含密钥，请勿公开）');
  };
  $('#syncForm').addEventListener('submit', e => {
    const f = e.target.elements;
    enableSync({ space: f.space.value.trim(), key: f.key.value });
    e.preventDefault();
    refreshSyncDialog();
  });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => syncCfg && setSync('offline', '当前离线，联网后将自动同步'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (joined) { enableSync(joined).then(() => toast('已通过配对链接开启同步')); }
  else if (syncCfg) { setSync('syncing'); startPolling(); syncNow(); }
  else setSync('off');
}

init();
})();
