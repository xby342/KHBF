"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtMoney, todayStr } from "../lib/dates";
import { computeKpis, computeRanking, computeReminders, computeStages, computeTrend, type Reminder } from "../lib/stats";
import { STAGE_COLORS, type Visit } from "../lib/types";
import { Icon, StageBadge } from "./ui";

interface Props {
  visits: Visit[];
  endDate: string;
  onOpen: (id: string) => void;
  onMarkDone: (id: string) => void;
}

const wan = (n: number) => (n >= 1e4 ? `${Math.round(n / 1e4)}万` : String(n));

export default function Dashboard({ visits, endDate, onOpen, onMarkDone }: Props) {
  const today = todayStr();
  const [unit, setUnit] = useState<"week" | "month">("week");
  const kpis = useMemo(() => computeKpis(visits, today), [visits, today]);
  const trend = useMemo(() => computeTrend(visits, unit, endDate), [visits, unit, endDate]);
  const stages = useMemo(() => computeStages(visits), [visits]);
  const ranking = useMemo(() => computeRanking(visits, 8), [visits]);
  const reminders = useMemo(() => computeReminders(visits, today), [visits, today]);

  const funnelMax = Math.max(1, ...stages.map((s) => s.count));
  const pie = stages.filter((s) => s.count > 0);
  const rankMax = Math.max(1, ...ranking.map((r) => r.count));

  return (
    <div className="dash">
      <div className="kpis">
        <Kpi label="拜访总次数" value={String(kpis.total)} sub={`本月 ${kpis.thisMonth} 次`} tone="indigo" />
        <Kpi label="覆盖客户" value={String(kpis.customers)} sub="按客户名称去重" tone="sky" />
        <Kpi label="在谈商机预计金额" value={fmtMoney(kpis.pipelineAmount)} sub="按客户最新进展，不含赢单/输单" tone="amber" />
        <Kpi label="已赢单金额" value={fmtMoney(kpis.wonAmount)} sub="按客户最新进展统计" tone="green" />
        <Kpi label="待跟进" value={String(kpis.overdue + kpis.dueSoon)} sub={`${kpis.overdue} 条逾期 · ${kpis.dueSoon} 条 7 天内`} tone={kpis.overdue ? "red" : "slate"} />
      </div>

      <div className="dash-grid">
        <section className="card span2">
          <header className="card-h">
            <h3>拜访次数趋势</h3>
            <div className="seg">
              <button className={unit === "week" ? "on" : ""} onClick={() => setUnit("week")}>
                按周
              </button>
              <button className={unit === "month" ? "on" : ""} onClick={() => setUnit("month")}>
                按月
              </button>
            </div>
          </header>
          <div className="chart">
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                <Tooltip
                  labelFormatter={(_l, p) => (unit === "week" ? `${p?.[0]?.payload?.key ?? ""} 起的一周` : (p?.[0]?.payload?.key ?? ""))}
                  contentStyle={{ borderRadius: 10, border: "1px solid #e5e7eb" }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="visits" name="拜访次数" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Line dataKey="customers" name="拜访客户数" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card">
          <header className="card-h">
            <h3>待跟进提醒</h3>
            <span className="muted">{reminders.length} 条</span>
          </header>
          <ReminderList reminders={reminders.slice(0, 8)} onOpen={onOpen} onMarkDone={onMarkDone} />
          {reminders.length > 8 && <p className="muted more">还有 {reminders.length - 8} 条，请在“拜访记录”中按跟进状态筛选</p>}
        </section>

        <section className="card">
          <header className="card-h">
            <h3>商机阶段漏斗</h3>
            <span className="muted">按客户最新进展</span>
          </header>
          <div className="funnel">
            {stages.map((s) => (
              <div className="funnel-row" key={s.stage}>
                <span className="funnel-name">{s.stage}</span>
                <div className="funnel-track">
                  <div
                    className="funnel-bar"
                    style={{ width: `${s.count ? Math.max(14, (s.count / funnelMax) * 100) : 0}%`, background: STAGE_COLORS[s.stage] }}
                  >
                    {s.count > 0 && <b>{s.count}</b>}
                  </div>
                </div>
                <span className="funnel-amt">{s.amount ? fmtMoney(s.amount) : "—"}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <header className="card-h">
            <h3>阶段分布</h3>
            <span className="muted">客户数占比</span>
          </header>
          {pie.length === 0 ? (
            <Empty />
          ) : (
            <div className="chart">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={pie} dataKey="count" nameKey="stage" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none">
                    {pie.map((s) => (
                      <Cell key={s.stage} fill={STAGE_COLORS[s.stage]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v, n) => [`${v} 家`, n]} contentStyle={{ borderRadius: 10, border: "1px solid #e5e7eb" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="card">
          <header className="card-h">
            <h3>各阶段预计金额</h3>
            <span className="muted">单位：元</span>
          </header>
          <div className="chart">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={stages} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="stage" tick={{ fontSize: 11 }} tickLine={false} interval={0} />
                <YAxis tickFormatter={wan} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v) => [fmtMoney(Number(v)), "预计金额"]} contentStyle={{ borderRadius: 10, border: "1px solid #e5e7eb" }} />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={36}>
                  {stages.map((s) => (
                    <Cell key={s.stage} fill={STAGE_COLORS[s.stage]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card span3">
          <header className="card-h">
            <h3>客户拜访频次排行</h3>
            <span className="muted">Top {ranking.length}</span>
          </header>
          {ranking.length === 0 ? (
            <Empty />
          ) : (
            <ol className="rank">
              {ranking.map((r, i) => (
                <li key={r.customer}>
                  <span className={`rank-no n${i + 1}`}>{i + 1}</span>
                  <div className="rank-main">
                    <div className="rank-line">
                      <span className="rank-name" title={r.customer}>
                        {r.customer}
                      </span>
                      <span className="rank-count">{r.count} 次</span>
                    </div>
                    <div className="rank-track">
                      <div style={{ width: `${(r.count / rankMax) * 100}%` }} />
                    </div>
                    <div className="rank-meta">
                      最近 {r.lastVisit} · <StageBadge stage={r.stage} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <div className={`kpi tone-${tone}`}>
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
}

function Empty() {
  return <p className="empty-note">当前筛选条件下暂无数据</p>;
}

function ReminderList({ reminders, onOpen, onMarkDone }: { reminders: Reminder[]; onOpen: (id: string) => void; onMarkDone: (id: string) => void }) {
  if (reminders.length === 0) {
    return (
      <div className="empty-note ok">
        <Icon name="check" size={22} />
        <span>没有待跟进事项，一切就绪</span>
      </div>
    );
  }
  const label = (r: Reminder) =>
    r.urgency === "overdue" ? `逾期 ${-r.days} 天` : r.urgency === "today" ? "今天" : `${r.days} 天后`;
  return (
    <ul className="reminders">
      {reminders.map((r) => (
        <li key={r.visit.id} className={`rem ${r.urgency}`}>
          <button className="rem-main" onClick={() => onOpen(r.visit.id)}>
            <span className={`rem-tag ${r.urgency}`}>{label(r)}</span>
            <b>{r.visit.customer}</b>
            <small>
              {r.visit.followUpDate}
              {r.visit.nextActions ? ` · ${r.visit.nextActions.replace(/\s+/g, " ").slice(0, 40)}` : ""}
            </small>
          </button>
          <button className="btn ghost sm" onClick={() => onMarkDone(r.visit.id)} title="标记为已跟进">
            <Icon name="check" size={14} />
            已跟进
          </button>
        </li>
      ))}
    </ul>
  );
}
