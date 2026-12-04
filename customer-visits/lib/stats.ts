import { addDays, addMonths, diffDays, monthKey, monthLabel, todayStr, weekLabel, weekStart } from "./dates";
import { OPEN_STAGES, STAGES, type Stage, type Visit } from "./types";

export function latestPerCustomer(visits: Visit[]): Visit[] {
  const map = new Map<string, Visit>();
  for (const v of visits) {
    const cur = map.get(v.customer);
    if (!cur || v.visitAt > cur.visitAt) map.set(v.customer, v);
  }
  return [...map.values()];
}

export interface Kpis {
  total: number;
  thisMonth: number;
  customers: number;
  pipelineAmount: number;
  wonAmount: number;
  overdue: number;
  dueSoon: number;
}

export function computeKpis(visits: Visit[], today: string = todayStr()): Kpis {
  const latest = latestPerCustomer(visits);
  const month = monthKey(today);
  const pending = visits.filter((v) => v.followUpDate && !v.followUpDone);
  return {
    total: visits.length,
    thisMonth: visits.filter((v) => monthKey(v.visitAt) === month).length,
    customers: latest.length,
    pipelineAmount: latest.filter((v) => OPEN_STAGES.includes(v.stage)).reduce((s, v) => s + v.amount, 0),
    wonAmount: latest.filter((v) => v.stage === "赢单").reduce((s, v) => s + v.amount, 0),
    overdue: pending.filter((v) => v.followUpDate < today).length,
    dueSoon: pending.filter((v) => v.followUpDate >= today && v.followUpDate <= addDays(today, 7)).length,
  };
}

export interface TrendPoint {
  key: string;
  label: string;
  visits: number;
  customers: number;
}

export function computeTrend(
  visits: Visit[],
  unit: "week" | "month",
  endDate: string,
  buckets = 12,
): TrendPoint[] {
  const keyOf = (d: string) => (unit === "week" ? weekStart(d) : monthKey(d));
  const endKey = keyOf(endDate);
  const keys: string[] = [];
  for (let i = buckets - 1; i >= 0; i--) {
    keys.push(unit === "week" ? addDays(endKey, -7 * i) : addMonths(endKey, -i));
  }
  const counts = new Map<string, { n: number; c: Set<string> }>(keys.map((k) => [k, { n: 0, c: new Set() }]));
  for (const v of visits) {
    const e = counts.get(keyOf(v.visitAt.slice(0, 10)));
    if (e) {
      e.n++;
      e.c.add(v.customer);
    }
  }
  return keys.map((k) => ({
    key: k,
    label: unit === "week" ? weekLabel(k) : `${Number(k.slice(5, 7))}月`,
    visits: counts.get(k)!.n,
    customers: counts.get(k)!.c.size,
  }));
}

export interface StageRow {
  stage: Stage;
  count: number;
  amount: number;
}

export function computeStages(visits: Visit[]): StageRow[] {
  const latest = latestPerCustomer(visits);
  return STAGES.map((stage) => {
    const list = latest.filter((v) => v.stage === stage);
    return { stage, count: list.length, amount: list.reduce((s, v) => s + v.amount, 0) };
  });
}

export interface RankRow {
  customer: string;
  count: number;
  lastVisit: string;
  stage: Stage;
}

export function computeRanking(visits: Visit[], limit = 10): RankRow[] {
  const map = new Map<string, RankRow & { lastAt: string }>();
  for (const v of visits) {
    const cur = map.get(v.customer);
    if (!cur) map.set(v.customer, { customer: v.customer, count: 1, lastVisit: v.visitAt.slice(0, 10), lastAt: v.visitAt, stage: v.stage });
    else {
      cur.count++;
      if (v.visitAt > cur.lastAt) {
        cur.lastAt = v.visitAt;
        cur.lastVisit = v.visitAt.slice(0, 10);
        cur.stage = v.stage;
      }
    }
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt))
    .slice(0, limit)
    .map(({ lastAt: _l, ...r }) => r);
}

export type Urgency = "overdue" | "today" | "soon" | "later";

export interface Reminder {
  visit: Visit;
  urgency: Urgency;
  days: number;
}

export function computeReminders(visits: Visit[], today: string = todayStr()): Reminder[] {
  return visits
    .filter((v) => v.followUpDate && !v.followUpDone)
    .map((visit) => {
      const days = diffDays(visit.followUpDate, today);
      const urgency: Urgency = days < 0 ? "overdue" : days === 0 ? "today" : days <= 7 ? "soon" : "later";
      return { visit, urgency, days };
    })
    .sort((a, b) => a.visit.followUpDate.localeCompare(b.visit.followUpDate));
}

export type GroupBy = "month" | "week" | "customer" | "stage";

export interface GroupRow {
  key: string;
  label: string;
  count: number;
  customers: number;
  amount: number;
  lastVisit: string;
  pending: number;
  stageMix: string;
}

export function computeGroups(visits: Visit[], by: GroupBy): GroupRow[] {
  const keyOf = (v: Visit): string => {
    const d = v.visitAt.slice(0, 10);
    switch (by) {
      case "month":
        return monthKey(d);
      case "week":
        return weekStart(d);
      case "customer":
        return v.customer;
      case "stage":
        return v.stage;
    }
  };
  const groups = new Map<string, Visit[]>();
  for (const v of visits) {
    const k = keyOf(v);
    groups.set(k, [...(groups.get(k) ?? []), v]);
  }
  const rows: GroupRow[] = [...groups.entries()].map(([key, list]) => {
    const latest = latestPerCustomer(list);
    const mix = new Map<Stage, number>();
    for (const v of latest) mix.set(v.stage, (mix.get(v.stage) ?? 0) + 1);
    const label =
      by === "month"
        ? monthLabel(key)
        : by === "week"
          ? `${key} 起的一周`
          : key;
    return {
      key,
      label,
      count: list.length,
      customers: latest.length,
      amount: latest.filter((v) => v.stage !== "输单").reduce((s, v) => s + v.amount, 0),
      lastVisit: list.reduce((m, v) => (v.visitAt > m ? v.visitAt : m), "").slice(0, 10),
      pending: list.filter((v) => v.followUpDate && !v.followUpDone).length,
      stageMix: STAGES.filter((s) => mix.has(s))
        .map((s) => `${s}${mix.get(s)}`)
        .join(" / "),
    };
  });
  if (by === "stage") rows.sort((a, b) => STAGES.indexOf(a.key as Stage) - STAGES.indexOf(b.key as Stage));
  else if (by === "customer") rows.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, "zh-CN"));
  else rows.sort((a, b) => b.key.localeCompare(a.key));
  return rows;
}
