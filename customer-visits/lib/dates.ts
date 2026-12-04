const p = (n: number) => String(n).padStart(2, "0");

export function todayStr(now: Date = new Date()): string {
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function parse(d: string): number {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

function fmt(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

export function addDays(d: string, n: number): string {
  return fmt(parse(d) + n * 86400000);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parse(a) - parse(b)) / 86400000);
}

export function weekStart(d: string): string {
  const dow = new Date(parse(d)).getUTCDay();
  return addDays(d, -((dow + 6) % 7));
}

export function monthKey(d: string): string {
  return d.slice(0, 7);
}

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${p((idx % 12) + 1)}`;
}

export function weekLabel(start: string): string {
  return `${start.slice(5, 7)}/${start.slice(8, 10)}`;
}

export function monthLabel(key: string): string {
  return `${key.slice(0, 4)}年${Number(key.slice(5, 7))}月`;
}

export function fmtDateTime(v: string): string {
  return v ? v.replace("T", " ") : "";
}

export function fmtMoney(n: number): string {
  if (!n) return "¥0";
  if (Math.abs(n) >= 1e8) return `¥${(n / 1e8).toFixed(2).replace(/\.?0+$/, "")} 亿`;
  if (Math.abs(n) >= 1e4) return `¥${(n / 1e4).toFixed(2).replace(/\.?0+$/, "")} 万`;
  return `¥${n.toLocaleString("zh-CN")}`;
}
