"use client";

import { fmtDateTime, fmtMoney, todayStr } from "../lib/dates";
import type { Filters, SortKey } from "../lib/filters";
import type { Visit } from "../lib/types";
import { Icon, StageBadge } from "./ui";

interface Props {
  visits: Visit[];
  total: number;
  filters: Filters;
  onSort: (k: SortKey) => void;
  onOpen: (id: string, tab?: "edit" | "summary") => void;
  onDelete: (v: Visit) => void;
  onMarkDone: (id: string) => void;
  onCreate: () => void;
}

function Follow({ v }: { v: Visit }) {
  if (!v.followUpDate) return <span className="muted">—</span>;
  if (v.followUpDone) return <span className="fu done">已跟进 · {v.followUpDate.slice(5)}</span>;
  const overdue = v.followUpDate < todayStr();
  return <span className={`fu ${overdue ? "overdue" : "pending"}`}>{overdue ? "已逾期 · " : "待跟进 · "}{v.followUpDate.slice(5)}</span>;
}

export default function VisitList({ visits, total, filters, onSort, onOpen, onDelete, onMarkDone, onCreate }: Props) {
  if (visits.length === 0) {
    return (
      <div className="card empty-state">
        <Icon name="doc" size={34} />
        <h3>{total === 0 ? "还没有拜访记录" : "没有符合条件的记录"}</h3>
        <p>{total === 0 ? "点击下方按钮，记录第一次客户拜访。" : "试试调整搜索词或清除筛选条件。"}</p>
        {total === 0 && (
          <button className="btn primary" onClick={onCreate}>
            <Icon name="plus" /> 新增拜访
          </button>
        )}
      </div>
    );
  }
  const th = (k: SortKey, label: string) => (
    <th>
      <button className={`th-btn ${filters.sortKey === k ? "on" : ""}`} onClick={() => onSort(k)}>
        {label}
        {filters.sortKey === k ? (filters.sortDir === "asc" ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
  return (
    <>
      <div className="card table-card">
        <table className="table">
          <thead>
            <tr>
              {th("visitAt", "拜访时间")}
              {th("customer", "客户 / 联系人")}
              <th>拜访目的 / 结论</th>
              {th("stage", "阶段")}
              {th("amount", "预计金额")}
              {th("followUpDate", "跟进")}
              <th className="actions-col" />
            </tr>
          </thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id} onClick={() => onOpen(v.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(v.id)}>
                <td className="nowrap">{fmtDateTime(v.visitAt)}</td>
                <td>
                  <b>{v.customer}</b>
                  <div className="sub">{v.contact || "—"}{v.location ? ` · ${v.location}` : ""}</div>
                </td>
                <td className="wide">
                  <div className="clamp">{v.purpose || v.keyPoints || "—"}</div>
                  {v.conclusion && <div className="sub clamp">结论：{v.conclusion}</div>}
                  {v.tags.length > 0 && (
                    <div className="tags">
                      {v.tags.map((t) => (
                        <span key={t} className="tag">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td>
                  <StageBadge stage={v.stage} />
                </td>
                <td className="nowrap num">{v.amount ? fmtMoney(v.amount) : "—"}</td>
                <td className="nowrap">
                  <Follow v={v} />
                </td>
                <td className="actions-col" onClick={(e) => e.stopPropagation()}>
                  <div className="row-actions">
                    {v.canEdit && v.followUpDate && !v.followUpDone && (
                      <button className="icon-btn" title="标记已跟进" aria-label="标记已跟进" onClick={() => onMarkDone(v.id)}>
                        <Icon name="check" />
                      </button>
                    )}
                    <button className="icon-btn" title="拜访摘要" aria-label="拜访摘要" onClick={() => onOpen(v.id, "summary")}>
                      <Icon name="doc" />
                    </button>
                    <button className="icon-btn" title="编辑" aria-label="编辑" onClick={() => onOpen(v.id)}>
                      <Icon name="edit" />
                    </button>
                    {v.canEdit && (
                      <button className="icon-btn danger" title="删除" aria-label="删除" onClick={() => onDelete(v)}>
                        <Icon name="trash" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="cards">
        {visits.map((v) => (
          <article key={v.id} className="card vcard" onClick={() => onOpen(v.id)}>
            <header>
              <b>{v.customer}</b>
              <StageBadge stage={v.stage} />
            </header>
            <div className="sub">
              {fmtDateTime(v.visitAt)}
              {v.contact ? ` · ${v.contact}` : ""}
            </div>
            {v.location && <div className="sub">{v.location}</div>}
            {(v.purpose || v.keyPoints) && <p className="clamp">{v.purpose || v.keyPoints}</p>}
            <div className="vcard-foot">
              <span className="num">{v.amount ? fmtMoney(v.amount) : ""}</span>
              <Follow v={v} />
            </div>
            {v.tags.length > 0 && (
              <div className="tags">
                {v.tags.map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>
            )}
            <div className="vcard-actions" onClick={(e) => e.stopPropagation()}>
              {v.canEdit && v.followUpDate && !v.followUpDone && (
                <button className="btn ghost sm" onClick={() => onMarkDone(v.id)}>
                  <Icon name="check" size={14} /> 已跟进
                </button>
              )}
              <button className="btn ghost sm" onClick={() => onOpen(v.id, "summary")}>
                <Icon name="doc" size={14} /> 摘要
              </button>
              {v.canEdit && (
                <button className="btn ghost sm danger" onClick={() => onDelete(v)}>
                  <Icon name="trash" size={14} /> 删除
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
