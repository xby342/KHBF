import { addDays, weekStart } from "./dates";

export type ExportScope = "day" | "week" | "year" | "filter";

export interface ExportRange {
  scope: "day" | "week" | "year";
  from: string;
  to: string;
  label: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(d: string): boolean {
  if (!DATE_RE.test(d)) return false;
  const [y, m, day] = d.split("-").map(Number);
  if (y < 1970 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}

export function isValidYear(y: string): boolean {
  return /^\d{4}$/.test(y) && Number(y) >= 1970 && Number(y) <= 2100;
}

// day: YYYY-MM-DD；week: 该周内任意一天（按周一为起点归一化）；year: YYYY
export function rangeFor(scope: "day" | "week" | "year", value: string): ExportRange | null {
  if (scope === "year") {
    if (!isValidYear(value)) return null;
    return { scope, from: `${value}-01-01`, to: `${value}-12-31`, label: `${value}年` };
  }
  if (!isValidDate(value)) return null;
  if (scope === "day") return { scope, from: value, to: value, label: value };
  const from = weekStart(value);
  const to = addDays(from, 6);
  return { scope, from, to, label: `${from}至${to}` };
}

export function inRange(visitAt: string, r: { from: string; to: string }): boolean {
  const d = visitAt.slice(0, 10);
  return d >= r.from && d <= r.to;
}
