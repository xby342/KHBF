"use client";

import { useMemo, useState } from "react";
import { addDays, todayStr, weekStart } from "../lib/dates";
import { filtersToParams, type Filters } from "../lib/filters";
import { inRange, isValidDate, rangeFor, type ExportScope } from "../lib/exportRange";
import type { Visit } from "../lib/types";
import { Icon } from "./ui";

interface Props {
  visits: Visit[];
  filters: Filters;
  shown: number;
  onClose: () => void;
}

const SCOPES: { key: ExportScope; title: string; sub: string }[] = [
  { key: "day", title: "某一天", sub: "导出所选日期当天的拜访记录" },
  { key: "week", title: "某一周", sub: "周一至周日，选择周内任意一天即可" },
  { key: "year", title: "某一年", sub: "导出所选年份全年的拜访记录" },
  { key: "filter", title: "按当前筛选", sub: "沿用列表上的搜索、筛选与排序" },
];

function filenameFrom(res: Response, fallback: string): string {
  const cd = res.headers.get("content-disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch {
      /* fall through */
    }
  }
  return /filename="([^"]+)"/i.exec(cd)?.[1] ?? fallback;
}

export default function ExportDialog({ visits, filters, shown, onClose }: Props) {
  const today = todayStr();
  const thisYear = Number(today.slice(0, 4));
  const [scope, setScope] = useState<ExportScope>("day");
  const [day, setDay] = useState(today);
  const [week, setWeek] = useState(today);
  const [year, setYear] = useState(String(thisYear));
  const [busy, setBusy] = useState<"" | "xlsx" | "csv">("");
  const [error, setError] = useState("");

  const years = useMemo(() => {
    const ys = visits.map((v) => Number(v.visitAt.slice(0, 4))).filter(Number.isFinite);
    const lo = Math.min(thisYear - 4, ...ys);
    const hi = Math.max(thisYear + 1, ...ys);
    return Array.from({ length: hi - lo + 1 }, (_, i) => hi - i);
  }, [visits, thisYear]);

  const value = scope === "day" ? day : scope === "week" ? week : year;
  const range = scope === "filter" ? null : rangeFor(scope, value);
  const count = scope === "filter" ? shown : range ? visits.filter((v) => inRange(v.visitAt, range)).length : 0;
  const invalid = scope !== "filter" && !range;
  const wkStart = isValidDate(week) ? weekStart(week) : "";

  const hint = invalid
    ? "请选择有效的日期或年份"
    : count === 0
      ? scope === "filter"
        ? "当前筛选下没有记录，请先调整筛选条件"
        : `${range!.label}没有拜访记录，换个${scope === "day" ? "日期" : scope === "week" ? "周" : "年份"}试试`
      : scope === "filter"
        ? `将导出当前筛选结果，共 ${count} 条`
        : `${range!.label}共 ${count} 条拜访记录`;

  const shiftWeek = (n: number) => {
    if (wkStart) setWeek(addDays(wkStart, n * 7));
  };

  const download = async (format: "xlsx" | "csv") => {
    if (invalid || count === 0 || busy) return;
    setBusy(format);
    setError("");
    try {
      const sp = scope === "filter" ? filtersToParams(filters) : new URLSearchParams({ scope, value });
      sp.set("format", format);
      const res = await fetch(`/api/export?${sp.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        let msg = `导出失败（${res.status}）`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) msg = data.error;
        } catch {
          /* non-JSON */
        }
        setError(msg);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filenameFrom(res, `visits.${format}`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onClose();
    } catch {
      setError("网络连接失败，请稍后重试");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="modal-root center" role="dialog" aria-modal="true" aria-label="导出拜访记录">
      <div className="scrim dim" onClick={onClose} />
      <div className="sheet export-sheet">
        <header className="sheet-h">
          <h2>导出拜访记录</h2>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet-body">
          <div className="export-scopes" role="radiogroup" aria-label="导出范围">
            {SCOPES.map((s) => (
              <div key={s.key} className={`export-opt ${scope === s.key ? "on" : ""}`}>
                <label className="export-opt-h">
                  <input type="radio" name="export-scope" checked={scope === s.key} onChange={() => setScope(s.key)} />
                  <span>
                    <b>{s.title}</b>
                    <small>{s.sub}</small>
                  </span>
                </label>
                {scope === s.key && s.key === "day" && (
                  <div className="export-ctl">
                    <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="选择日期" />
                    <button className="btn ghost sm" onClick={() => setDay(today)}>
                      今天
                    </button>
                  </div>
                )}
                {scope === s.key && s.key === "week" && (
                  <div className="export-ctl">
                    <button className="btn ghost sm" onClick={() => shiftWeek(-1)} aria-label="上一周" disabled={!wkStart}>
                      ‹ 上一周
                    </button>
                    <input type="date" value={week} onChange={(e) => setWeek(e.target.value)} aria-label="选择周内任意一天" />
                    <button className="btn ghost sm" onClick={() => shiftWeek(1)} aria-label="下一周" disabled={!wkStart}>
                      下一周 ›
                    </button>
                    <button className="btn ghost sm" onClick={() => setWeek(today)}>
                      本周
                    </button>
                    {wkStart && (
                      <span className="export-range">
                        {wkStart} 至 {addDays(wkStart, 6)}
                      </span>
                    )}
                  </div>
                )}
                {scope === s.key && s.key === "year" && (
                  <div className="export-ctl">
                    <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="选择年份">
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y} 年
                        </option>
                      ))}
                    </select>
                    <button className="btn ghost sm" onClick={() => setYear(String(thisYear))}>
                      今年
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className={`export-hint ${invalid || count === 0 ? "empty" : ""}`} role="status">
            {hint}
          </p>
          {error && (
            <p className="export-hint error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="sheet-f export-f">
          <button className="btn primary" onClick={() => void download("xlsx")} disabled={invalid || count === 0 || !!busy}>
            <Icon name="download" size={16} />
            {busy === "xlsx" ? "正在生成…" : "导出 Excel"}
          </button>
          <button className="btn" onClick={() => void download("csv")} disabled={invalid || count === 0 || !!busy}>
            {busy === "csv" ? "正在生成…" : "导出 CSV"}
          </button>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            取消
          </button>
        </footer>
      </div>
    </div>
  );
}
