(() => {
'use strict';

const STORE = 'visit-tracker.customers.v2';
const LEGACY_STORE = 'visit-tracker.records.v1';
const SYNC_KEY = STORE + '.sync';
const STAGES = ['初步接触', '需求确认', '方案报价', '商务谈判', '赢单', '流失'];
const STAGE_COLOR = {
  '初步接触': '#8b9dc3', '需求确认': '#4f9cf5', '方案报价': '#7c5cff',
  '商务谈判': '#f59e0b', '赢单': '#16a34a', '流失': '#ef4444'
};
const SOURCES = ['陌生拜访', '电话/线上开发', '展会/活动', '老客户复购', '其他'];
const SOURCE_COLOR = { '陌生拜访': '#4f6df5', '电话/线上开发': '#22c1c3', '展会/活动': '#7c5cff', '老客户复购': '#f59e0b', '其他': '#ec4899', '未填写': '#b6bdd0' };
const CLOSED = ['赢单', '流失'];
const STALE_DAYS = 14;
const SPACE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MIN_KEY = 10;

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
const sourceLabel = r => (r.source === '其他' && r.sourceNote ? `其他：${r.sourceNote}` : r.source || '');
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function loadJson(k, d) {
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
}

// ---- 主题颜色：CSS 变量 + localStorage（仅本机保存，不进入同步数据）----
const THEME_KEY = STORE + '.theme';
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const THEME_VARS = ['--brand', '--brand2', '--brand-text', '--on-brand', '--bg', '--card', '--ink', '--muted', '--line', '--scheme'];
const PRESETS = [
  { id: 'default', name: '默认蓝紫', brand: '#4f6df5', brand2: '#7c5cff' },
  { id: 'ocean', name: '海洋青', brand: '#0891b2', brand2: '#2563eb' },
  { id: 'forest', name: '森林绿', brand: '#16a34a', brand2: '#0d9488' },
  { id: 'sunset', name: '落日橙', brand: '#ea580c', brand2: '#db2777' },
  { id: 'rose', name: '玫瑰红', brand: '#e11d48', brand2: '#c026d3' },
  { id: 'graphite', name: '石墨灰', brand: '#475569', brand2: '#64748b' },
  { id: 'night', name: '深色夜间', brand: '#7c8cff', brand2: '#b18cff', dark: true }
];
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = c => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map((v, i) => v * t + y[i] * (1 - t))); };
const lum = h => { const [r, g, b] = hex2rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function rgb2hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const sat = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, sat, l];
}
function hsl2hex(h, sat, l) {
  const k = n => (n + h / 30) % 12, a = sat * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgb2hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
function readableOn(color, bg, min = 4.5) {
  if (contrast(color, bg) >= min) return color;
  const [h, sat, l0] = rgb2hsl(hex2rgb(color)), step = lum(bg) > 0.4 ? -0.02 : 0.02;
  for (let l = l0; l > 0 && l < 1; l += step) { const c = hsl2hex(h, sat, l); if (contrast(c, bg) >= min) return c; }
  return lum(bg) > 0.4 ? '#000000' : '#ffffff';
}
function resolveTheme(saved) {
  if (!saved) return null;
  const preset = PRESETS.find(p => p.id === saved.preset);
  if (preset && preset.id === 'default') return null;
  const brand = preset ? preset.brand : saved.custom;
  if (!HEX_RE.test(brand || '')) return null;
  const dark = preset ? !!preset.dark : !!saved.dark;
  let brand2 = preset?.brand2;
  if (!brand2) { const [h, sat, l] = rgb2hsl(hex2rgb(brand)); brand2 = hsl2hex((h + 28) % 360, sat, l); }
  const c = dark
    ? { bg: mix(brand, '#0e111a', 0.07), card: mix(brand, '#1a1f2c', 0.06), ink: '#e8ebf4', muted: '#a3abc0' }
    : { bg: mix(brand, '#ffffff', 0.07), card: '#ffffff', ink: '#1c2333', muted: '#5f6880' };
  c.line = dark ? mix('#ffffff', c.card, 0.14) : mix(c.ink, c.bg, 0.12);
  const brandText = readableOn(brand, c.card);
  const onBrand = ['#ffffff', '#111827'].map(t => [t, Math.min(contrast(t, brand), contrast(t, brand2))]).sort((a, b) => b[1] - a[1])[0][0];
  return { ...c, brand, brand2, brandText, onBrand, dark, adjusted: brandText.toLowerCase() !== brand.toLowerCase() };
}
function applyTheme(saved) {
  const root = document.documentElement.style, t = resolveTheme(saved);
  THEME_VARS.forEach(v => root.removeProperty(v));
  if (t) {
    Object.entries({ '--brand': t.brand, '--brand2': t.brand2, '--brand-text': t.brandText, '--on-brand': t.onBrand, '--bg': t.bg, '--card': t.card, '--ink': t.ink, '--muted': t.muted, '--line': t.line, '--scheme': t.dark ? 'dark' : 'light' })
      .forEach(([k, v]) => root.setProperty(k, v));
  }
  document.getElementById('metaTheme')?.setAttribute('content', t ? t.brand : '#4f6df5');
  return t;
}
function loadTheme() {
  const t = loadJson(THEME_KEY, null);
  if (!t || typeof t !== 'object') return null;
  if (t.preset) return PRESETS.some(p => p.id === t.preset) ? { preset: t.preset } : null;
  return HEX_RE.test(t.custom || '') ? { custom: t.custom.toLowerCase(), dark: !!t.dark } : null;
}
function saveTheme(t) {
  try { t ? localStorage.setItem(THEME_KEY, JSON.stringify(t)) : localStorage.removeItem(THEME_KEY); } catch {}
}
let theme = loadTheme();
applyTheme(theme);

let tombstones = loadJson(STORE + '.tomb', []);
let records = loadRecords();
let syncCfg = loadJson(SYNC_KEY, null);
const syncState = { status: 'off', last: 0, msg: '' };
let syncing = false, syncAgain = false, syncTimer = null, pushTimer = null;
const filters = { range: '30', stage: '', source: '', q: '' };
let sort = { k: 'lastVisit', dir: -1 };
let metric = 'new';
let gran = 'auto';
let editingId = null;
let formCtx = { isNew: true, origLast: '', origVisits: 1, visitsManual: false, lastTouched: false };

function persist() {
  localStorage.setItem(STORE, JSON.stringify(records));
  localStorage.setItem(STORE + '.tomb', JSON.stringify(tombstones));
}
function save() { persist(); scheduleSync(); }
const tombstone = id => tombstones.push({ id, deleted: true, updatedAt: Date.now() });

function aggregateLegacy(rows) {
  const groups = new Map();
  rows.filter(r => r.company && r.date).forEach(r => (groups.get(r.company) || groups.set(r.company, []).get(r.company)).push(r));
  const now = Date.now();
  return [...groups.values()].map(list => {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const last = list[list.length - 1];
    return {
      id: uid(), updatedAt: now, company: last.company, contact: last.contact || '', industry: last.industry || '',
      source: '', sourceNote: '', stage: STAGES.includes(last.stage) ? last.stage : STAGES[0], amount: num(last.amount),
      firstVisit: list[0].date, lastVisit: last.date, visits: list.length, notes: last.notes || ''
    };
  });
}

function loadRecords() {
  const cur = loadJson(STORE, null);
  if (cur) return cur;
  const legacy = loadJson(LEGACY_STORE, []);
  if (!legacy.length) return [];
  const migrated = aggregateLegacy(legacy);
  legacy.forEach(r => tombstones.push({ id: r.id, deleted: true, updatedAt: Date.now() }));
  localStorage.setItem(STORE, JSON.stringify(migrated));
  localStorage.setItem(STORE + '.tomb', JSON.stringify(tombstones));
  return migrated;
}

function sampleData() {
  const companies = [
    ['华创科技', '互联网'], ['恒信制造', '制造业'], ['远航物流', '物流'], ['明德教育', '教育'],
    ['安泰医疗', '医疗'], ['天成地产', '房地产'], ['瑞丰金融', '金融'], ['蓝海零售', '零售'],
    ['启明能源', '能源'], ['鼎盛汽车', '制造业'], ['云帆软件', '互联网'], ['嘉禾食品', '零售'],
    ['新锐传媒', '互联网'], ['广厦建设', '房地产'], ['康宁药业', '医疗'], ['金桥银行', '金融']
  ];
  const contacts = ['王总监', '李经理', '陈总', '刘主任', '周总', '吴经理', '郑总监', '孙总'];
  const notes = ['确认了采购预算和时间表', '客户对报价有疑虑，需要调整方案', '介绍了产品核心功能，反馈积极', '需要引入技术负责人参与评审', '竞品也在接触，需加快节奏', '已发送合同草案，等待法务审核', '参观了现场，了解了业务流程', '约定下周安排产品演示'];
  const referrals = ['张总转介绍', '李经理朋友推荐', '行业协会介绍', '老客户王总转介绍'];
  const stageByVisits = v => [0, 0, 1, 2, 3, 3, 4][Math.min(v, 6)];
  let seed = 20260101;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const t = new Date();
  return companies.map(([company, industry]) => {
    const visits = 1 + Math.floor(rnd() * 7);
    const firstAgo = 10 + Math.floor(rnd() * 100);
    const lastAgo = visits === 1 ? firstAgo : Math.floor(rnd() * Math.min(firstAgo, 45));
    let stage = STAGES[stageByVisits(visits)];
    if (rnd() < 0.15 && visits > 2) stage = '流失';
    const source = pick(SOURCES);
    return {
      id: uid(), updatedAt: Date.now(), sample: true, company, industry, contact: pick(contacts),
      source, sourceNote: source === '其他' ? pick(referrals) : '', stage,
      amount: Math.round((10 + rnd() * 190) * 10) / 10,
      firstVisit: ymd(addDays(t, -firstAgo)), lastVisit: ymd(addDays(t, -lastAgo)), visits, notes: pick(notes)
    };
  });
}

function inRange(date) {
  if (filters.range === 'all') return true;
  const start = ymd(addDays(new Date(), -(+filters.range - 1)));
  return date >= start && date <= today();
}

function matches(r, skip = {}) {
  if (!skip.range && !inRange(r.lastVisit)) return false;
  if (!skip.stage && filters.stage && r.stage !== filters.stage) return false;
  if (!skip.source && filters.source && (r.source || '未填写') !== filters.source) return false;
  if (filters.q) {
    const q = filters.q.toLowerCase();
    if (![r.company, r.contact, r.notes, r.industry, r.source, r.sourceNote].some(x => (x || '').toLowerCase().includes(q))) return false;
  }
  return true;
}

function groupBy(list, key) {
  const m = new Map();
  list.forEach(r => { const k = r[key] || '未填写'; (m.get(k) || m.set(k, []).get(k)).push(r); });
  return m;
}

const tooltip = html => `data-tip="${esc(html)}"`;

function render() {
  const list = records.filter(r => matches(r));
  renderKpis(list);
  renderTrend(records.filter(r => matches(r, { range: 1 })));
  renderSource(records.filter(r => matches(r, { source: 1 })));
  renderStage(records.filter(r => matches(r, { stage: 1 })));
  renderIndustry(list);
  renderVisits(list);
  renderFollowups(list);
  renderTable(list);
  syncOptions();
}

function windowRange(offsetPeriods) {
  const n = +filters.range;
  return [ymd(addDays(new Date(), -(n * (offsetPeriods + 1) - 1))), ymd(addDays(new Date(), -(n * offsetPeriods)))];
}

function renderKpis(list) {
  const open = list.filter(r => !CLOSED.includes(r.stage));
  const won = list.filter(r => r.stage === '赢单');
  const lost = list.filter(r => r.stage === '流失');
  const winRate = won.length + lost.length ? Math.round(won.length / (won.length + lost.length) * 100) : null;
  const totalVisits = list.reduce((s, r) => s + num(r.visits), 0);
  const stale = open.filter(r => diffDays(today(), r.lastVisit) >= STALE_DAYS).sort((a, b) => a.lastVisit.localeCompare(b.lastVisit));

  let sub1 = `${open.length} 位跟进中`;
  if (filters.range !== 'all') {
    const base = records.filter(r => matches(r, { range: 1 }));
    const [s, e] = windowRange(0), [ps, pe] = windowRange(1);
    const cur = base.filter(r => r.firstVisit >= s && r.firstVisit <= e).length;
    const prev = base.filter(r => r.firstVisit >= ps && r.firstVisit <= pe).length;
    sub1 = `本期新增 ${cur} 位`;
    if (prev) { const d = Math.round((cur - prev) / prev * 100); sub1 += ` <span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}%</span>`; }
  }
  const cards = [
    ['客户数', list.length, '位', sub1, 'var(--brand)'],
    ['累计拜访次数', totalVisits, '次', `平均每位 ${list.length ? (totalVisits / list.length).toFixed(1) : 0} 次`, '#22c1c3'],
    ['跟进中商机', money(open.reduce((s, r) => s + num(r.amount), 0)), '', `${open.length} 位客户在推进`, '#7c5cff'],
    ['赢单金额', money(won.reduce((s, r) => s + num(r.amount), 0)), '', `${won.length} 位已成交`, '#16a34a'],
    ['赢单率', winRate === null ? '--' : winRate, winRate === null ? '' : '%', `赢 ${won.length} / 流失 ${lost.length}`, '#f59e0b'],
    [`超${STALE_DAYS}天未拜访`, stale.length, '位', stale.length ? `<span class="down">最久 ${diffDays(today(), stale[0].lastVisit)} 天未拜访</span>` : '都在及时跟进', stale.length ? '#ef4444' : '#8b9dc3']
  ];
  $('#kpis').innerHTML = cards.map(([l, v, u, s, c]) =>
    `<div class="kpi" style="--c:${c}"><div class="l">${l}</div><div class="v">${v}<small>${u}</small></div><div class="s">${s}</div></div>`).join('');
}

function bucketKey(dateStr, g) {
  const d = parse(dateStr);
  if (g === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  if (g === 'week') return ymd(addDays(d, -((d.getDay() + 6) % 7)));
  return dateStr;
}

function renderTrend(list) {
  const el = $('#chartTrend');
  const dateOf = r => (metric === 'last' ? r.lastVisit : r.firstVisit);
  const valueOf = r => (metric === 'amount' ? num(r.amount) : 1);
  $('#trendHint').textContent = { new: '按「初次拜访时间」统计每个时间段新认识的客户数', last: '按「最新拜访时间」统计每个时间段最后一次拜访的客户数', amount: '按「初次拜访时间」统计新增客户的预计金额' }[metric];
  const end = today();
  const start = filters.range === 'all'
    ? ([...list.map(dateOf)].sort()[0] || end)
    : ymd(addDays(new Date(), -(+filters.range - 1)));
  const inWin = list.filter(r => dateOf(r) >= start && dateOf(r) <= end);
  if (!inWin.length) { el.innerHTML = '<div class="nodata">所选时间段内暂无数据</div>'; return; }
  const span = diffDays(end, start) + 1;
  const g = gran === 'auto' ? (span <= 45 ? 'day' : span <= 200 ? 'week' : 'month') : gran;

  const buckets = new Map();
  for (let cur = parse(start), endD = parse(end); cur <= endD; cur = addDays(cur, 1)) buckets.set(bucketKey(ymd(cur), g), 0);
  inWin.forEach(r => { const k = bucketKey(dateOf(r), g); buckets.set(k, (buckets.get(k) || 0) + valueOf(r)); });
  const data = [...buckets.entries()];
  const vals = data.map(([, v]) => v);
  const max = niceMax(Math.max(...vals, 1));
  const W = 760, H = 270, L = 46, R = 12, T = 14, B = 34;
  const iw = W - L - R, ih = H - T - B;
  const bw = iw / data.length;
  const barW = Math.max(2, Math.min(34, bw * 0.68));
  const unit = metric === 'amount' ? '万' : '位';
  const gName = { day: '日', week: '周', month: '月' }[g];

  let s = `<svg viewBox="0 0 ${W} ${H}"><g class="axis">`;
  for (let i = 0; i <= 4; i++) {
    const y = T + ih - (ih * i) / 4;
    s += `<line class="grid-line" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmtAxis(max * i / 4)}</text>`;
  }
  const every = Math.ceil(data.length / 12);
  data.forEach(([k], i) => {
    if (i % every) return;
    const txt = g === 'month' ? k.slice(2) : k.slice(5);
    s += `<text x="${L + bw * i + bw / 2}" y="${H - 12}" text-anchor="middle">${g === 'week' ? txt + '起' : txt}</text>`;
  });
  s += '</g>';
  data.forEach(([k, v], i) => {
    const h = (v / max) * ih;
    const x = L + bw * i + (bw - barW) / 2;
    const tip = `${g === 'week' ? k + ' 起的一周' : k}\n${metric === 'amount' ? '预计金额 ' + Math.round(v * 10) / 10 + ' 万' : v + ' 位客户'}`;
    s += `<rect class="bar" ${tooltip(tip)} x="${x}" y="${T + ih - h}" width="${barW}" height="${Math.max(h, v ? 2 : 0)}" rx="${Math.min(4, barW / 2)}" fill="url(#gt)" style="animation-delay:${Math.min(i * 12, 400)}ms"/>`;
  });
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const ay = T + ih - (avg / max) * ih;
  s += `<line x1="${L}" x2="${W - R}" y1="${ay}" y2="${ay}" stroke="#f59e0b" stroke-dasharray="5 4"/><text x="${W - R}" y="${ay - 5}" text-anchor="end" font-size="11" fill="#f59e0b">每${gName}平均 ${avg.toFixed(1)}${unit}</text>`;
  s += `<defs><linearGradient id="gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--brand2)"/><stop offset="1" style="stop-color:var(--brand)"/></linearGradient></defs></svg>`;
  el.innerHTML = s;
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 8 ? 8 : 10) * p;
}
function fmtAxis(v) { return v >= 1000 ? (v / 1000) + 'k' : (Math.round(v * 10) / 10).toString(); }

function renderSource(list) {
  const el = $('#chartSource');
  const counts = [...SOURCES, '未填写'].map(name => {
    const rs = list.filter(r => (r.source || '未填写') === name);
    const notes = name === '其他' ? [...new Set(rs.map(r => r.sourceNote).filter(Boolean))] : [];
    return { name, v: rs.length, c: SOURCE_COLOR[name], notes };
  }).filter(x => x.v);
  const total = counts.reduce((s, x) => s + x.v, 0);
  if (!total) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const R = 60, C = 2 * Math.PI * R;
  let off = 0, arcs = '';
  counts.forEach((x, i) => {
    const len = (x.v / total) * C;
    const dim = filters.source && filters.source !== x.name;
    const extra = x.notes.length ? '\n' + x.notes.slice(0, 5).join('\n') + (x.notes.length > 5 ? '\n…' : '') : '';
    arcs += `<circle class="seg-arc" data-filter="source" data-val="${esc(x.name)}" ${tooltip(`${x.name}\n${x.v} 位 · ${Math.round(x.v / total * 100)}%${extra}`)} cx="90" cy="90" r="${R}" fill="none" stroke="${x.c}" stroke-width="26" stroke-dasharray="${Math.max(len - 1.5, 0.5)} ${C - len + 1.5}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)" opacity="${dim ? .25 : 1}" style="animation-delay:${i * 80}ms"/>`;
    off += len;
  });
  el.innerHTML = `<div class="donut-wrap"><svg viewBox="0 0 180 180">${arcs}<text x="90" y="88" text-anchor="middle" font-size="26" font-weight="700" style="fill:var(--ink)">${total}</text><text x="90" y="106" text-anchor="middle" font-size="11" style="fill:var(--muted)">位客户</text></svg>
  <div class="legend">${counts.map(x => `<div data-filter="source" data-val="${esc(x.name)}" class="${filters.source && filters.source !== x.name ? 'dim' : ''}"><i style="background:${x.c}"></i>${esc(x.name)}<b>${x.v}</b></div>`).join('')}</div></div>`;
}

function renderStage(list) {
  const el = $('#chartStage');
  if (!list.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const rows = STAGES.map(s => {
    const cs = list.filter(r => r.stage === s);
    return { s, n: cs.length, amt: cs.reduce((a, r) => a + num(r.amount), 0) };
  });
  const max = Math.max(...rows.map(r => r.n), 1);
  const W = 460, rowH = 36, L = 74, R = 70;
  let svg = `<svg viewBox="0 0 ${W} ${rows.length * rowH + 6}">`;
  rows.forEach((r, i) => {
    const y = i * rowH + 4;
    const w = Math.max((r.n / max) * (W - L - R), r.n ? 4 : 0);
    const dim = filters.stage && filters.stage !== r.s;
    svg += `<g class="click" data-filter="stage" data-val="${r.s}" opacity="${dim ? .3 : 1}" ${tooltip(`${r.s}\n${r.n} 位客户\n预计金额 ${Math.round(r.amt * 10) / 10} 万`)}>
      <rect x="0" y="${y - 2}" width="${W}" height="${rowH - 4}" fill="transparent"/>
      <text x="0" y="${y + 18}" font-size="12.5" style="fill:var(--ink)">${r.s}</text>
      <rect class="hbar hl" x="${L}" y="${y + 4}" width="${w}" height="20" rx="6" fill="${STAGE_COLOR[r.s]}" style="animation-delay:${i * 60}ms"/>
      <text x="${L + w + 8}" y="${y + 19}" font-size="12" style="fill:var(--muted)">${r.n} 位 · ${money(r.amt)}</text></g>`;
  });
  el.innerHTML = svg + '</svg>';
}

function renderIndustry(list) {
  const el = $('#chartIndustry');
  const g = [...groupBy(list, 'industry')].map(([k, rs]) => ({ k, n: rs.length, amt: rs.reduce((s, r) => s + num(r.amount), 0) })).sort((a, b) => b.n - a.n).slice(0, 8);
  if (!g.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const max = Math.max(...g.map(x => x.n));
  el.innerHTML = `<div class="rank">${g.map(x => `<div class="rank-row" style="cursor:default" ${tooltip(`${x.k}\n${x.n} 位客户\n预计金额 ${Math.round(x.amt * 10) / 10} 万`)}><div class="n">${esc(x.k)}</div><div class="t"><span style="width:${x.n / max * 100}%"></span></div><div class="m">${x.n} 位 · ${money(x.amt)}</div></div>`).join('')}</div>`;
}

function renderVisits(list) {
  const el = $('#chartVisits');
  if (!list.length) { el.innerHTML = '<div class="nodata">暂无数据</div>'; return; }
  const bins = [['1 次', v => v <= 1], ['2 次', v => v === 2], ['3 次', v => v === 3], ['4-5 次', v => v >= 4 && v <= 5], ['6 次以上', v => v >= 6]];
  const rows = bins.map(([name, f]) => ({ name, n: list.filter(r => f(num(r.visits))).length }));
  const max = Math.max(...rows.map(x => x.n), 1);
  el.innerHTML = `<div class="rank">${rows.map(x => `<div class="rank-row" style="cursor:default" ${tooltip(`${x.name}\n${x.n} 位客户`)}><div class="n">${x.name}</div><div class="t"><span style="width:${x.n / max * 100}%"></span></div><div class="m">${x.n} 位 · ${Math.round(x.n / list.length * 100)}%</div></div>`).join('')}</div>`;
}

function renderFollowups(list) {
  const el = $('#followups');
  const items = list.filter(r => !CLOSED.includes(r.stage)).sort((a, b) => a.lastVisit.localeCompare(b.lastVisit)).slice(0, 24);
  if (!items.length) { el.innerHTML = '<div class="nodata" style="grid-column:1/-1;height:80px">暂无跟进中的客户</div>'; return; }
  el.innerHTML = items.map(r => {
    const d = diffDays(today(), r.lastVisit);
    const c = d >= 30 ? '#ef4444' : d >= STALE_DAYS ? '#f59e0b' : 'var(--brand-text)';
    const txt = d <= 0 ? '今天拜访过' : `${d} 天前`;
    return `<div class="fu" style="--c:${c}" data-edit="${esc(r.id)}"><div class="a"><span>${esc(r.company)}</span><span class="tag">${txt}</span></div><div class="b">最新 ${esc(r.lastVisit)} · 共 ${num(r.visits)} 次 · ${esc(r.stage)} · ${money(num(r.amount))}</div><button class="mini" data-visit="${esc(r.id)}">＋拜访</button></div>`;
  }).join('');
}

function renderTable(list) {
  const k = sort.k;
  const numeric = ['amount', 'visits'].includes(k);
  const val = (r) => (k === 'source' ? sourceLabel(r) : numeric ? num(r[k]) : (r[k] || ''));
  const rows = [...list].sort((a, b) => {
    const x = val(a), y = val(b);
    return (x > y ? 1 : x < y ? -1 : 0) * sort.dir || b.lastVisit.localeCompare(a.lastVisit);
  });
  $('#rowCount').textContent = `共 ${rows.length} 位`;
  $('#empty').hidden = rows.length > 0;
  $('#table tbody').innerHTML = rows.map(r => {
    const stale = !CLOSED.includes(r.stage) && diffDays(today(), r.lastVisit) >= STALE_DAYS;
    return `<tr data-edit="${esc(r.id)}"><td><b>${esc(r.company)}</b></td><td>${esc(r.contact)}</td><td>${esc(r.industry)}</td><td>${esc(sourceLabel(r)) || '-'}</td>
    <td><span class="pill" style="--c:${STAGE_COLOR[r.stage] || '#888'}">${esc(r.stage)}</span></td><td class="r">${num(r.amount)}</td>
    <td>${esc(r.firstVisit)}</td><td class="${stale ? 'overdue' : ''}">${esc(r.lastVisit)}</td><td class="r"><b>${num(r.visits)}</b></td>
    <td class="notes" title="${esc(r.notes)}">${esc(r.notes)}</td><td><button class="mini" data-visit="${esc(r.id)}" title="最新拜访改为今天，次数 +1">＋拜访</button></td></tr>`;
  }).join('');
  document.querySelectorAll('#table th[data-k]').forEach(th => {
    th.querySelector('.arr')?.remove();
    if (th.dataset.k === sort.k) th.insertAdjacentHTML('beforeend', `<span class="arr">${sort.dir > 0 ? '▲' : '▼'}</span>`);
  });
}

function fillOptions(sel, values, all) {
  sel.innerHTML = `<option value="">${all}</option>` + values.map(v => `<option>${esc(v)}</option>`).join('');
}
function syncOptions() {
  $('#fStage').value = filters.stage;
  $('#fSource').value = filters.source;
  const dl = (id, vals) => $(id).innerHTML = [...new Set(vals.filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
  dl('#companyList', records.map(r => r.company));
  dl('#industryList', records.map(r => r.industry));
}

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  $('#toastMsg').textContent = msg;
  const u = $('#toastUndo');
  u.hidden = !undo;
  u.onclick = () => { undo(); t.hidden = true; };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, undo ? 5000 : 2200);
}

function recordVisit(id) {
  const r = records.find(x => x.id === id);
  if (!r) return;
  const before = { ...r };
  r.lastVisit = today() < r.firstVisit ? r.firstVisit : today();
  r.visits = num(r.visits) + 1;
  r.updatedAt = Date.now();
  save(); render();
  toast(`已记录「${r.company}」第 ${r.visits} 次拜访`, () => {
    records = records.map(x => (x.id === id ? { ...before, updatedAt: Date.now() } : x));
    save(); render();
  });
}

function syncSourceNote() {
  const f = $('#form').elements;
  $('#sourceNoteWrap').hidden = f.source.value !== '其他';
}

function recalcVisits() {
  const f = $('#form').elements;
  if (f.firstVisit.value) f.lastVisit.min = f.firstVisit.value;
  if (formCtx.isNew && !formCtx.lastTouched) f.lastVisit.value = f.firstVisit.value;
  if (f.lastVisit.value && f.firstVisit.value && f.lastVisit.value < f.firstVisit.value) f.lastVisit.value = f.firstVisit.value;
  if (formCtx.visitsManual) return;
  if (formCtx.isNew) f.visits.value = f.lastVisit.value > f.firstVisit.value ? 2 : 1;
  else f.visits.value = f.lastVisit.value !== formCtx.origLast ? formCtx.origVisits + 1 : formCtx.origVisits;
}

function openDialog(id) {
  editingId = id || null;
  const f = $('#form').elements;
  const t = today();
  const r = id ? records.find(x => x.id === id) : { firstVisit: t, lastVisit: t, visits: 1, source: SOURCES[0], stage: STAGES[0], amount: 0 };
  $('#dlgTitle').textContent = id ? '编辑客户' : '新增客户';
  $('#btnDelete').hidden = !id;
  ['company', 'contact', 'industry', 'source', 'sourceNote', 'stage', 'amount', 'firstVisit', 'lastVisit', 'visits', 'notes'].forEach(k => f[k].value = r[k] ?? '');
  formCtx = { isNew: !id, origLast: r.lastVisit, origVisits: num(r.visits) || 1, visitsManual: false, lastTouched: !!id };
  f.lastVisit.min = f.firstVisit.value;
  syncSourceNote();
  $('#visitTip').textContent = id ? '修改「最新拜访时间」会自动把拜访次数 +1，也可手动校正次数。' : '新增时拜访次数默认为 1；若最新拜访晚于初次拜访则默认为 2，可手动校正。';
  $('#dlg').showModal();
}

function csvEscape(v) { v = String(v ?? ''); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }
const CSV_COLS = [['company', '客户公司'], ['contact', '联系人'], ['industry', '行业'], ['source', '认识途径'], ['sourceNote', '途径说明'], ['stage', '客户阶段'], ['amount', '预计金额(万)'], ['firstVisit', '初次拜访'], ['lastVisit', '最新拜访'], ['visits', '拜访次数'], ['notes', '备注']];
const LEGACY_COLS = { '拜访日期': 'date', '拜访方式': 'type', '下次跟进': 'nextDate', '销售': 'owner' };

const sortedForExport = list => [...list].sort((a, b) => b.lastVisit.localeCompare(a.lastVisit) || a.company.localeCompare(b.company));
const cell = (r, k) => (k === 'amount' || k === 'visits' ? num(r[k]) : r[k] ?? '');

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
  const widths = [16, 10, 10, 18, 16, 10, 14, 12, 12, 10, 40];
  const xmlEsc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const str = (ref, v, st) => `<c r="${ref}" t="inlineStr"${st ? ` s="${st}"` : ''}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  let rows = `<row r="1">${CSV_COLS.map(([, n], i) => str(colLetter(i) + 1, n, 1)).join('')}</row>`;
  list.forEach((r, ri) => {
    const rn = ri + 2;
    rows += `<row r="${rn}">${CSV_COLS.map(([k], i) => {
      const ref = colLetter(i) + rn, v = cell(r, k);
      return k === 'amount' || k === 'visits' ? `<c r="${ref}"><v>${v}</v></c>` : str(ref, v);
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
  $('#cntFiltered').textContent = `（${records.filter(r => matches(r)).length} 位）`;
  $('#cntAll').textContent = `（${records.length} 位）`;
  $('#dlgExport').showModal();
}

async function doExport(e) {
  const f = e.target.elements;
  const list = sortedForExport(f.scope.value === 'all' ? records : records.filter(r => matches(r)));
  if (!list.length) { e.preventDefault(); toast('没有可导出的记录'); return; }
  const fmt = f.fmt.value;
  if (fmt === 'xlsx') exportXlsx(list);
  else if (fmt === 'csv') exportCsv(list);
  else if (fmt === 'json') exportJson(list.map(({ sample, ...r }) => r));
  else { await copyTable(list); toast(`已复制 ${list.length} 位客户，可直接粘贴`); return; }
  toast(`已导出 ${list.length} 位客户`);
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

function normalizeImported(items) {
  const legacy = items.filter(r => r.date && !r.firstVisit && !r.lastVisit);
  const current = items.filter(r => !(r.date && !r.firstVisit && !r.lastVisit));
  const out = aggregateLegacy(legacy);
  current.forEach(r => {
    const fv = isDate(r.firstVisit) ? r.firstVisit : '', lv = isDate(r.lastVisit) ? r.lastVisit : '';
    if (!r.company || !(fv || lv)) return;
    let first = fv || lv, last = lv || fv;
    if (last < first) [first, last] = [last, first];
    let source = r.source || '', note = r.sourceNote || '';
    if (source && !SOURCES.includes(source)) { note = note || source; source = '其他'; }
    out.push({
      id: uid(), updatedAt: Date.now(), company: String(r.company), contact: String(r.contact || ''), industry: String(r.industry || ''),
      source, sourceNote: source === '其他' ? String(note) : '', stage: STAGES.includes(r.stage) ? r.stage : STAGES[0],
      amount: num(r.amount), firstVisit: first, lastVisit: last, visits: Math.max(1, Math.floor(num(r.visits)) || 1), notes: String(r.notes || '')
    });
  });
  return out;
}

function importFile(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      let items;
      if (file.name.endsWith('.json')) items = JSON.parse(rd.result);
      else {
        const [head, ...body] = parseCsv(rd.result);
        const map = { ...LEGACY_COLS, ...Object.fromEntries(CSV_COLS.map(([k, n]) => [n, k])) };
        items = body.map(cols => Object.fromEntries(head.map((h, i) => [map[h.trim()] || h.trim(), (cols[i] ?? '').trim()])));
      }
      const valid = normalizeImported(items);
      records = records.concat(valid); save(); render();
      toast(`已导入 ${valid.length} 位客户`);
    } catch (e) { toast('导入失败：文件格式不正确'); }
  };
  rd.readAsText(file);
}

function setFilter(k, v) {
  filters[k] = filters[k] === v ? '' : v;
  render();
}

function init() {
  fillOptions($('#fStage'), STAGES, '全部阶段');
  fillOptions($('#fSource'), [...SOURCES, '未填写'], '全部认识途径');
  const form = $('#form');
  form.elements.source.innerHTML = '<option value="">未选择</option>' + SOURCES.map(s => `<option>${s}</option>`).join('');
  form.elements.stage.innerHTML = STAGES.map(s => `<option>${s}</option>`).join('');

  const seg = (id, cb) => $(id).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    cb(b.dataset.v); render();
  });
  seg('#rangeSeg', v => filters.range = v);
  seg('#metricSeg', v => metric = v);
  seg('#granSeg', v => gran = v);

  $('#fStage').onchange = e => { filters.stage = e.target.value; render(); };
  $('#fSource').onchange = e => { filters.source = e.target.value; render(); };
  $('#fQuery').oninput = e => { filters.q = e.target.value.trim(); render(); };
  $('#btnReset').onclick = () => {
    Object.assign(filters, { stage: '', source: '', q: '', range: '30' });
    $('#fQuery').value = '';
    $('#rangeSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === '30'));
    render();
  };

  document.addEventListener('click', e => {
    const v = e.target.closest('[data-visit]');
    if (v) { e.stopPropagation(); return recordVisit(v.dataset.visit); }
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

  form.elements.source.onchange = syncSourceNote;
  form.elements.firstVisit.onchange = recalcVisits;
  form.elements.lastVisit.onchange = () => { formCtx.lastTouched = true; recalcVisits(); };
  form.elements.visits.oninput = () => { formCtx.visitsManual = true; };

  $('#btnAdd').onclick = () => openDialog();
  $('#btnCancel').onclick = () => $('#dlg').close();
  $('#btnDelete').onclick = () => {
    if (!confirm('确定删除这位客户的记录吗？')) return;
    tombstone(editingId); records = records.filter(r => r.id !== editingId); save(); $('#dlg').close(); render(); toast('已删除');
  };
  form.addEventListener('submit', e => {
    const f = e.target.elements;
    const rec = { id: editingId || uid(), updatedAt: Date.now() };
    ['company', 'contact', 'industry', 'source', 'stage', 'firstVisit', 'lastVisit', 'notes'].forEach(k => rec[k] = f[k].value.trim());
    rec.sourceNote = rec.source === '其他' ? f.sourceNote.value.trim() : '';
    rec.amount = num(f.amount.value);
    rec.visits = Math.max(1, Math.floor(num(f.visits.value)) || 1);
    if (rec.lastVisit < rec.firstVisit) rec.lastVisit = rec.firstVisit;
    if (editingId) records = records.map(r => r.id === editingId ? rec : r); else records.push(rec);
    save(); render(); toast(editingId ? '已更新' : '已添加');
  });

  $('#btnSample').onclick = () => {
    if (records.length && !confirm('将追加示例数据到现有记录，继续吗？')) return;
    if (syncCfg && !confirm('同步已开启，示例数据也会同步到其他设备，确定吗？')) return;
    records = records.concat(sampleData()); save(); render(); toast('已载入示例数据');
  };
  $('#btnClear').onclick = () => {
    if (!records.length || !confirm('将清空全部客户记录，此操作不可恢复，确定吗？')) return;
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

function cleanRemote(r) {
  if (!r || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id)) return null;
  const updatedAt = num(r.updatedAt);
  if (r.deleted) return { id: r.id, deleted: true, updatedAt };
  if (!isDate(r.firstVisit) || !isDate(r.lastVisit)) return null;
  const str = v => (typeof v === 'string' ? v : '');
  return {
    id: r.id, updatedAt, company: str(r.company), contact: str(r.contact), industry: str(r.industry),
    source: SOURCES.includes(r.source) ? r.source : '', sourceNote: str(r.sourceNote),
    stage: STAGES.includes(r.stage) ? r.stage : STAGES[0], amount: num(r.amount),
    firstVisit: r.firstVisit, lastVisit: r.lastVisit, visits: Math.max(1, Math.floor(num(r.visits)) || 1), notes: str(r.notes)
  };
}

function applyRemote(list) {
  const map = new Map();
  records.forEach(r => map.set(r.id, r));
  tombstones.forEach(t => map.set(t.id, t));
  let changed = false;
  list.map(cleanRemote).filter(Boolean).forEach(r => {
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

function confirmJoin(cfg) {
  if (syncCfg && syncCfg.space === cfg.space && syncCfg.key === cfg.key) return false;
  const local = records.filter(r => !r.sample).length;
  const lines = [`配对链接请求加入同步空间「${cfg.space}」。`];
  if (syncCfg) lines.push(`这会替换当前的同步空间「${syncCfg.space}」。`);
  if (local) lines.push(`本机的 ${local} 位客户记录将上传到该空间，空间密钥持有人都能看到。`);
  lines.push('请确认这个链接来自你信任的人。是否加入？');
  return confirm(lines.join('\n\n'));
}

function readJoinLink() {
  if (!location.hash.startsWith('#join=')) return null;
  try {
    const cfg = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(6)))));
    history.replaceState(null, '', location.pathname + location.search);
    return typeof cfg.s === 'string' && typeof cfg.k === 'string' && SPACE_RE.test(cfg.s) && cfg.k.length >= MIN_KEY && cfg.k.length <= 128
      ? { space: cfg.s, key: cfg.k } : null;
  } catch { return null; }
}

function pairLink() {
  if (location.protocol === 'file:') return null;
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ s: syncCfg.space, k: syncCfg.key }))));
  return location.origin + location.pathname + '#join=' + payload;
}

function randomSpace() {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return 'kh-' + [...b].map(x => x.toString(36).padStart(2, '0')).join('');
}

function refreshSyncDialog() {
  const f = $('#syncForm').elements, on = !!syncCfg;
  if (on) { f.space.value = syncCfg.space; f.key.value = syncCfg.key; }
  else if (!f.space.value) f.space.value = randomSpace();
  $('#btnSyncOff').hidden = $('#btnSyncNow').hidden = $('#btnPair').hidden = !on;
  $('#btnSyncOn').textContent = on ? '保存并同步' : '开启同步';
  setSync(syncState.status, syncState.msg);
}

function initSync(joined) {
  const swatches = $('#swatches');
  swatches.innerHTML = PRESETS.map(p =>
    `<button type="button" class="swatch" data-id="${p.id}" aria-pressed="false"><i style="background:${p.dark ? `linear-gradient(135deg,#0e111a 50%,${p.brand} 50%)` : `linear-gradient(135deg,${p.brand},${p.brand2})`}"></i>${p.name}</button>`).join('');
  const refreshThemeUi = () => {
    const t = resolveTheme(theme), cur = theme?.preset || (theme ? '' : 'default');
    swatches.querySelectorAll('.swatch').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === cur)));
    $('#themeColor').value = t ? t.brand : PRESETS[0].brand;
    $('#themeDark').checked = !!t?.dark;
    $('#themeNote').textContent = t?.adjusted
      ? '主色较浅或较深，文字与链接颜色已自动调整以保证可读。'
      : '配色只保存在当前浏览器，刷新后保持；文字颜色会自动调整以保证可读。';
  };
  const setTheme = next => { theme = next; saveTheme(theme); applyTheme(theme); refreshThemeUi(); render(); };
  $('#btnTheme').onclick = () => { refreshThemeUi(); $('#dlgTheme').showModal(); };
  swatches.addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (b) setTheme(b.dataset.id === 'default' ? null : { preset: b.dataset.id });
  });
  $('#themeColor').addEventListener('input', e => setTheme({ custom: e.target.value.toLowerCase(), dark: $('#themeDark').checked }));
  $('#themeDark').addEventListener('change', e => setTheme({ custom: $('#themeColor').value.toLowerCase(), dark: e.target.checked }));
  $('#btnThemeReset').onclick = () => setTheme(null);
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
  // Earlier versions registered a caching service worker; sw.js is now a self-removing stub, so
  // nudge any existing registration to fetch it and drop stale caches without a manual clear.
  if (location.protocol.startsWith('http')) {
    navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => r.update().catch(() => {}))).catch(() => {});
    window.caches?.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
  }
  if (joined && confirmJoin(joined)) { enableSync(joined).then(() => toast('已通过配对链接开启同步')); }
  else if (syncCfg) { setSync('syncing'); startPolling(); syncNow(); }
  else setSync('off');
}

init();
})();
