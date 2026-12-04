"use client";

import { useMemo, useState } from "react";
import { fmtMoney, todayStr } from "../lib/dates";
import { computeGroups, type GroupBy } from "../lib/stats";
import { overallSummary } from "../lib/summary";
import type { Visit } from "../lib/types";
import { Icon } from "./ui";

const TABS: { key: GroupBy; label: string }[] = [
  { key: "month", label: "按月份" },
  { key: "week", label: "按周" },
  { key: "customer", label: "按客户" },
  { key: "stage", label: "按阶段" },
];

const COL: Record<GroupBy, string> = { month: "月份", week: "周", customer: "客户", stage: "商机阶段" };

export default function Summary({ visits, onToast }: { visits: Visit[]; onToast: (m: string) => void }) {
  const [by, setBy] = useState<GroupBy>("month");
  const today = todayStr();
  const rows = useMemo(() => computeGroups(visits, by), [visits, by]);
  const text = useMemo(() => overallSummary(visits, by, today), [visits, by, today]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      onToast("总结已复制到剪贴板");
    } catch {
      onToast("复制失败，请手动选择文字复制");
    }
  };

  return (
    <div className="summary">
      <section className="card">
        <header className="card-h">
          <h3>自动总结</h3>
          <button className="btn ghost sm" onClick={copy}>
            <Icon name="copy" size={14} /> 复制
          </button>
        </header>
        <pre className="summary-text">{text}</pre>
        <p className="muted small">基于当前筛选条件自动生成；在上方调整筛选即可生成不同范围的总结。</p>
      </section>

      <section className="card">
        <header className="card-h">
          <h3>分组汇总</h3>
          <div className="seg">
            {TABS.map((t) => (
              <button key={t.key} className={by === t.key ? "on" : ""} onClick={() => setBy(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
        </header>
        {rows.length === 0 ? (
          <p className="empty-note">当前筛选条件下暂无数据</p>
        ) : (
          <div className="table-scroll">
            <table className="table plain">
              <thead>
                <tr>
                  <th>{COL[by]}</th>
                  <th className="num">拜访次数</th>
                  <th className="num">客户数</th>
                  <th className="num">预计金额</th>
                  <th>最近拜访</th>
                  <th className="num">待跟进</th>
                  <th>阶段分布</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <b>{r.label}</b>
                    </td>
                    <td className="num">{r.count}</td>
                    <td className="num">{r.customers}</td>
                    <td className="num">{r.amount ? fmtMoney(r.amount) : "—"}</td>
                    <td className="nowrap">{r.lastVisit}</td>
                    <td className="num">{r.pending || "—"}</td>
                    <td className="sub">{r.stageMix}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">预计金额按各客户在该分组内最新一次拜访记录计算（不含已输单）。</p>
      </section>
    </div>
  );
}
