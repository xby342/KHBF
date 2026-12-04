"use client";

import { useMemo, useState } from "react";
import { defaultFilters, hasActiveFilters, type Filters, type FollowFilter, type SortKey } from "../lib/filters";
import { STAGES, STAGE_COLORS, type Stage, type Visit } from "../lib/types";
import { Icon } from "./ui";

const SORT_LABELS: Record<SortKey, string> = {
  visitAt: "拜访时间",
  customer: "客户名称",
  stage: "商机阶段",
  amount: "预计金额",
  followUpDate: "跟进日期",
};

const FOLLOW_LABELS: Record<FollowFilter, string> = {
  all: "全部跟进状态",
  overdue: "已逾期未跟进",
  pending: "待跟进",
  done: "已跟进",
  none: "无跟进计划",
};

interface Props {
  visits: Visit[];
  filters: Filters;
  onChange: (f: Filters) => void;
  shown: number;
  exportHref: (format: "xlsx" | "csv") => string;
}

export default function FilterBar({ visits, filters, onChange, shown, exportHref }: Props) {
  const [open, setOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const customers = useMemo(() => [...new Set(visits.map((v) => v.customer))].sort((a, b) => a.localeCompare(b, "zh-CN")), [visits]);
  const tags = useMemo(() => [...new Set(visits.flatMap((v) => v.tags))].sort((a, b) => a.localeCompare(b, "zh-CN")), [visits]);
  const set = (p: Partial<Filters>) => onChange({ ...filters, ...p });
  const toggleStage = (s: Stage) =>
    set({ stages: filters.stages.includes(s) ? filters.stages.filter((x) => x !== s) : [...filters.stages, s] });
  const active = hasActiveFilters(filters);

  return (
    <section className="filterbar card" aria-label="搜索与筛选">
      <div className="filter-top">
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            placeholder="搜索客户、联系人、要点、标签…"
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            aria-label="搜索"
          />
        </label>
        <button className={`btn ghost filter-toggle ${open ? "on" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name="filter" />
          <span>筛选{active ? " •" : ""}</span>
        </button>
        <div className="menu-wrap">
          <button className="btn ghost" onClick={() => setExportOpen(!exportOpen)} aria-expanded={exportOpen} disabled={shown === 0}>
            <Icon name="download" />
            <span>导出</span>
          </button>
          {exportOpen && (
            <>
              <div className="scrim" onClick={() => setExportOpen(false)} />
              <div className="menu" role="menu">
                <div className="menu-hint">按当前筛选导出 {shown} 条</div>
                <a role="menuitem" href={exportHref("xlsx")} onClick={() => setExportOpen(false)}>
                  Excel（.xlsx）
                </a>
                <a role="menuitem" href={exportHref("csv")} onClick={() => setExportOpen(false)}>
                  CSV（.csv）
                </a>
              </div>
            </>
          )}
        </div>
      </div>

      <div className={`filter-panel ${open ? "open" : ""}`}>
        <div className="chips" role="group" aria-label="商机阶段">
          {STAGES.map((s) => {
            const on = filters.stages.includes(s);
            return (
              <button
                key={s}
                className={`chip ${on ? "on" : ""}`}
                style={on ? { background: STAGE_COLORS[s], borderColor: STAGE_COLORS[s], color: "#fff" } : undefined}
                onClick={() => toggleStage(s)}
              >
                {s}
              </button>
            );
          })}
        </div>
        <div className="filter-grid">
          <label>
            <span>客户</span>
            <select value={filters.customer} onChange={(e) => set({ customer: e.target.value })}>
              <option value="">全部客户</option>
              {customers.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            <span>标签</span>
            <select value={filters.tag} onChange={(e) => set({ tag: e.target.value })}>
              <option value="">全部标签</option>
              {tags.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            <span>拜访日期从</span>
            <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label>
            <span>至</span>
            <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </label>
          <label>
            <span>跟进状态</span>
            <select value={filters.follow} onChange={(e) => set({ follow: e.target.value as FollowFilter })}>
              {(Object.keys(FOLLOW_LABELS) as FollowFilter[]).map((k) => (
                <option key={k} value={k}>
                  {FOLLOW_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>排序</span>
            <div className="sort-row">
              <select value={filters.sortKey} onChange={(e) => set({ sortKey: e.target.value as SortKey })}>
                {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                  <option key={k} value={k}>
                    {SORT_LABELS[k]}
                  </option>
                ))}
              </select>
              <button className="btn ghost sm" onClick={() => set({ sortDir: filters.sortDir === "asc" ? "desc" : "asc" })} title="切换升降序">
                {filters.sortDir === "asc" ? "升序 ↑" : "降序 ↓"}
              </button>
            </div>
          </label>
        </div>
      </div>

      <div className="filter-foot">
        <span>
          显示 <b>{shown}</b> / {visits.length} 条记录
        </span>
        {active && (
          <button className="link" onClick={() => onChange({ ...defaultFilters, sortKey: filters.sortKey, sortDir: filters.sortDir })}>
            清除筛选
          </button>
        )}
      </div>
    </section>
  );
}
