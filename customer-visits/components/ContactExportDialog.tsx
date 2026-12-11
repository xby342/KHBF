"use client";

import { useState } from "react";
import { Icon } from "./ui";

interface Props {
  total: number;
  shown: number;
  companyCount: number;
  company: string;
  q: string;
  hasFilter: boolean;
  onClose: () => void;
}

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

export default function ContactExportDialog({ total, shown, companyCount, company, q, hasFilter, onClose }: Props) {
  const [scope, setScope] = useState<"all" | "filter">(hasFilter ? "filter" : "all");
  const [busy, setBusy] = useState<"" | "xlsx" | "csv">("");
  const [error, setError] = useState("");

  const count = scope === "all" ? total : shown;

  const download = async (format: "xlsx" | "csv") => {
    if (count === 0 || busy) return;
    setBusy(format);
    setError("");
    try {
      const sp = new URLSearchParams({ format, scope });
      if (scope === "filter") {
        if (company) sp.set("company", company);
        if (q.trim()) sp.set("q", q.trim());
      }
      const res = await fetch(`/api/contacts/export?${sp.toString()}`, { cache: "no-store" });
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
      a.download = filenameFrom(res, `contacts.${format}`);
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
    <div className="modal-root center" role="dialog" aria-modal="true" aria-label="导出联系通讯录">
      <div className="scrim dim" onClick={onClose} />
      <div className="sheet export-sheet">
        <header className="sheet-h">
          <h2>导出联系通讯录</h2>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet-body">
          <div className="export-scopes" role="radiogroup" aria-label="导出范围">
            <div className={`export-opt ${scope === "all" ? "on" : ""}`}>
              <label className="export-opt-h">
                <input type="radio" name="contact-export-scope" checked={scope === "all"} onChange={() => setScope("all")} />
                <span>
                  <b>全部联系人</b>
                  <small>
                    共 {total} 位联系人 · {companyCount} 家公司（按公司与姓名排序）
                  </small>
                </span>
              </label>
            </div>
            <div className={`export-opt ${scope === "filter" ? "on" : ""}`}>
              <label className="export-opt-h">
                <input type="radio" name="contact-export-scope" checked={scope === "filter"} onChange={() => setScope("filter")} />
                <span>
                  <b>按当前筛选导出</b>
                  <small>
                    {hasFilter
                      ? `当前筛选结果，共 ${shown} 位联系人`
                      : `当前未设置筛选，将导出全部 ${shown} 位联系人`}
                  </small>
                </span>
              </label>
            </div>
          </div>
          <p className={`export-hint ${count === 0 ? "empty" : ""}`} role="status">
            {count === 0
              ? "当前范围内没有可导出的联系人"
              : `将导出 ${count} 位联系人，包含公司、姓名、职务、部门、电话、邮箱、微信、备注`}
          </p>
          {error && (
            <p className="export-hint error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="sheet-f export-f">
          <button className="btn primary" onClick={() => void download("xlsx")} disabled={count === 0 || !!busy}>
            <Icon name="download" size={16} />
            {busy === "xlsx" ? "正在生成…" : "导出 Excel"}
          </button>
          <button className="btn" onClick={() => void download("csv")} disabled={count === 0 || !!busy}>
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
