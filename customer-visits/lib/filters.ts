import type { Stage, Visit } from "./types";
import { STAGES } from "./types";
import { todayStr } from "./dates";

export type FollowFilter = "all" | "overdue" | "pending" | "done" | "none";
export type SortKey = "visitAt" | "customer" | "stage" | "amount" | "followUpDate";

export interface Filters {
  q: string;
  stages: Stage[];
  customer: string;
  tag: string;
  from: string;
  to: string;
  follow: FollowFilter;
  sortKey: SortKey;
  sortDir: "asc" | "desc";
}

export const defaultFilters: Filters = {
  q: "",
  stages: [],
  customer: "",
  tag: "",
  from: "",
  to: "",
  follow: "all",
  sortKey: "visitAt",
  sortDir: "desc",
};

const SORT_KEYS: SortKey[] = ["visitAt", "customer", "stage", "amount", "followUpDate"];
const FOLLOWS: FollowFilter[] = ["all", "overdue", "pending", "done", "none"];

export function filtersToParams(f: Filters): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.stages.length) sp.set("stages", f.stages.join(","));
  if (f.customer) sp.set("customer", f.customer);
  if (f.tag) sp.set("tag", f.tag);
  if (f.from) sp.set("from", f.from);
  if (f.to) sp.set("to", f.to);
  if (f.follow !== "all") sp.set("follow", f.follow);
  sp.set("sortKey", f.sortKey);
  sp.set("sortDir", f.sortDir);
  return sp;
}

export function filtersFromParams(sp: URLSearchParams): Filters {
  const sortKey = sp.get("sortKey") as SortKey;
  const follow = sp.get("follow") as FollowFilter;
  return {
    q: (sp.get("q") ?? "").slice(0, 200),
    stages: (sp.get("stages") ?? "")
      .split(",")
      .filter((s): s is Stage => (STAGES as readonly string[]).includes(s)),
    customer: (sp.get("customer") ?? "").slice(0, 100),
    tag: (sp.get("tag") ?? "").slice(0, 50),
    from: /^\d{4}-\d{2}-\d{2}$/.test(sp.get("from") ?? "") ? sp.get("from")! : "",
    to: /^\d{4}-\d{2}-\d{2}$/.test(sp.get("to") ?? "") ? sp.get("to")! : "",
    follow: FOLLOWS.includes(follow) ? follow : "all",
    sortKey: SORT_KEYS.includes(sortKey) ? sortKey : "visitAt",
    sortDir: sp.get("sortDir") === "asc" ? "asc" : "desc",
  };
}

export function hasActiveFilters(f: Filters): boolean {
  return Boolean(f.q || f.stages.length || f.customer || f.tag || f.from || f.to || f.follow !== "all");
}

export function applyFilters(visits: Visit[], f: Filters, today: string = todayStr()): Visit[] {
  const q = f.q.trim().toLowerCase();
  const out = visits.filter((v) => {
    if (q) {
      const hay = [v.customer, v.contact, v.location, v.purpose, v.keyPoints, v.needs, v.conclusion, v.nextActions, v.tags.join(" ")]
        .join("\n")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.stages.length && !f.stages.includes(v.stage)) return false;
    if (f.customer && v.customer !== f.customer) return false;
    if (f.tag && !v.tags.includes(f.tag)) return false;
    const d = v.visitAt.slice(0, 10);
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
    switch (f.follow) {
      case "overdue":
        if (!v.followUpDate || v.followUpDone || v.followUpDate >= today) return false;
        break;
      case "pending":
        if (!v.followUpDate || v.followUpDone) return false;
        break;
      case "done":
        if (!v.followUpDate || !v.followUpDone) return false;
        break;
      case "none":
        if (v.followUpDate) return false;
        break;
    }
    return true;
  });
  return sortVisits(out, f.sortKey, f.sortDir);
}

export function sortVisits(list: Visit[], key: SortKey, dir: "asc" | "desc"): Visit[] {
  const m = dir === "asc" ? 1 : -1;
  const stageIdx = (s: Stage) => STAGES.indexOf(s);
  return [...list].sort((a, b) => {
    let c = 0;
    switch (key) {
      case "visitAt":
        c = a.visitAt.localeCompare(b.visitAt);
        break;
      case "customer":
        c = a.customer.localeCompare(b.customer, "zh-CN");
        break;
      case "stage":
        c = stageIdx(a.stage) - stageIdx(b.stage);
        break;
      case "amount":
        c = a.amount - b.amount;
        break;
      case "followUpDate": {
        // 无跟进日期的记录始终排在最后
        if (!a.followUpDate && !b.followUpDate) c = 0;
        else if (!a.followUpDate) return 1;
        else if (!b.followUpDate) return -1;
        else c = a.followUpDate.localeCompare(b.followUpDate);
        break;
      }
    }
    if (c === 0) c = a.visitAt.localeCompare(b.visitAt) * -1;
    return c * m;
  });
}
