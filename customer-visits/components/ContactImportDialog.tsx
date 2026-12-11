"use client";

import { useMemo, useRef, useState } from "react";
import {
  FIELD_OPTIONS,
  buildContactsFromRows,
  detectColumns,
  detectHeaderRowIndex,
  parseSpreadsheetFile,
  type ColumnDetection,
  type ContactField,
  type ParsedSheet,
} from "../lib/contactImport";
import type { ContactInput } from "../lib/types";
import { Icon } from "./ui";

interface Props {
  onImport: (contacts: ContactInput[], skipDuplicates: boolean) => Promise<{ added: number; skipped: number } | undefined>;
  onClose: () => void;
}

export default function ContactImportDialog({ onImport, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [hasHeader, setHasHeader] = useState(true);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [detected, setDetected] = useState<ColumnDetection[]>([]);
  const [mapping, setMapping] = useState<Record<number, ContactField>>({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  const applySheet = (sheet: ParsedSheet, useHeader: boolean, forcedHeaderIdx?: number) => {
    const hIdx = useHeader ? (forcedHeaderIdx ?? detectHeaderRowIndex(sheet.rows)) : 0;
    const cols = detectColumns(sheet.rows, hIdx, useHeader);
    const nextMap: Record<number, ContactField> = {};
    for (const c of cols) nextMap[c.index] = c.field;
    setHeaderRowIndex(hIdx);
    setDetected(cols);
    setMapping(nextMap);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setParsing(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.length === 0 || parsed[0].rows.length === 0) {
        setError("表格内容为空，请检查文件内容");
        setSheets([]);
        return;
      }
      setFileName(file.name);
      setSheets(parsed);
      setSheetIdx(0);
      setHasHeader(true);
      applySheet(parsed[0], true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "解析文件失败，请确认文件为 .xlsx 或 .csv 格式");
      setSheets([]);
    } finally {
      setParsing(false);
    }
  };

  const activeSheet = sheets[sheetIdx];

  const { contacts, skippedEmpty } = useMemo(() => {
    if (!activeSheet) return { contacts: [] as ContactInput[], skippedEmpty: 0 };
    return buildContactsFromRows(activeSheet.rows, headerRowIndex, hasHeader, mapping);
  }, [activeSheet, headerRowIndex, hasHeader, mapping]);

  const hasNameCol = Object.values(mapping).includes("name");
  const unmappedCount = detected.filter((c) => !mapping[c.index]).length;

  const submit = async () => {
    if (contacts.length === 0 || importing) return;
    setImporting(true);
    setError("");
    const res = await onImport(contacts, skipDuplicates);
    setImporting(false);
    if (res) onClose();
  };

  return (
    <div className="modal-root center" role="dialog" aria-modal="true" aria-label="导入通讯录">
      <div className="scrim dim" onClick={onClose} />
      <div className="sheet import-sheet">
        <header className="sheet-h">
          <div>
            <h2>导入通讯录表格</h2>
            {fileName && <span className="save-state">{fileName}</span>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="关闭">
            <Icon name="close" />
          </button>
        </header>

        <div className="sheet-body">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.csv"
            style={{ display: "none" }}
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {!activeSheet ? (
            <div className="import-drop" onClick={() => inputRef.current?.click()}>
              <Icon name="upload" size={32} />
              <b>{parsing ? "正在解析表格…" : "点击选择 Excel（.xlsx）或 CSV（.csv）文件"}</b>
              <p>自动识别中英文表头（公司、姓名、职务、部门、电话/手机、邮箱、微信、备注），未识别的列可手动映射。</p>
              <button type="button" className="btn primary" disabled={parsing}>
                选择文件
              </button>
            </div>
          ) : (
            <div className="import-config">
              <div className="import-bar">
                {sheets.length > 1 && (
                  <label className="import-inline">
                    <span>工作表</span>
                    <select
                      value={sheetIdx}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        setSheetIdx(idx);
                        applySheet(sheets[idx], hasHeader);
                      }}
                    >
                      {sheets.map((s, i) => (
                        <option key={s.name} value={i}>
                          {s.name}（{s.rows.length} 行）
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="import-check">
                  <input
                    type="checkbox"
                    checked={hasHeader}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setHasHeader(next);
                      applySheet(activeSheet, next);
                    }}
                  />
                  <span>首行（第 {headerRowIndex + 1} 行）为表头</span>
                </label>
                <label className="import-check">
                  <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
                  <span>跳过已存在的重复联系人</span>
                </label>
                <button type="button" className="btn ghost sm" onClick={() => inputRef.current?.click()}>
                  更换文件
                </button>
              </div>

              <div className="import-sec">
                <div className="import-sec-h">
                  <h3>列映射确认</h3>
                  <span className="muted">
                    共识别 {detected.length - unmappedCount}/{detected.length} 列
                    {unmappedCount > 0 ? ` · ${unmappedCount} 列待确认或忽略` : ""}
                  </span>
                </div>
                <div className="map-list">
                  {detected.map((col) => {
                    const current = mapping[col.index] ?? "";
                    const badge =
                      current === ""
                        ? { text: "未映射", cls: "warn" }
                        : col.confidence === "header" && current === col.field
                          ? { text: "表头识别", cls: "ok" }
                          : col.confidence === "content" && current === col.field
                            ? { text: "内容推断", cls: "ok" }
                            : { text: "已手动指定", cls: "ok" };
                    return (
                      <div key={col.index} className={`map-row ${current === "" ? "unmapped" : ""}`}>
                        <div className="map-src">
                          <div className="map-head">
                            <b>{col.header}</b>
                            <span className={`map-badge ${badge.cls}`}>{badge.text}</span>
                          </div>
                          <small>{col.samples.length ? col.samples.join(" · ") : "（空列）"}</small>
                        </div>
                        <select
                          aria-label={`映射列 ${col.header}`}
                          value={current}
                          onChange={(e) => setMapping((m) => ({ ...m, [col.index]: e.target.value as ContactField }))}
                        >
                          {FIELD_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              {!hasNameCol && (
                <p className="export-hint empty" role="status">
                  请至少将一列映射为「姓名（必填）」，否则无法导入联系人。
                </p>
              )}

              {hasNameCol && (
                <div className="import-sec">
                  <div className="import-sec-h">
                    <h3>导入预览（前 {Math.min(contacts.length, 6)} 条）</h3>
                    <span className="muted">
                      有效 {contacts.length} 条{skippedEmpty > 0 ? ` · 忽略 ${skippedEmpty} 条缺少姓名的行` : ""}
                    </span>
                  </div>
                  {contacts.length === 0 ? (
                    <p className="export-hint empty">没有可导入的有效记录，请检查列映射是否正确。</p>
                  ) : (
                    <div className="table-wrap import-preview">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>公司</th>
                            <th>姓名</th>
                            <th>职务</th>
                            <th>电话</th>
                            <th>邮箱</th>
                          </tr>
                        </thead>
                        <tbody>
                          {contacts.slice(0, 6).map((c, idx) => (
                            <tr key={idx}>
                              <td>{c.company || "未填写公司"}</td>
                              <td>{c.name}</td>
                              <td>{[c.title, c.department].filter(Boolean).join(" · ") || "—"}</td>
                              <td>{c.phone || "—"}</td>
                              <td>{c.email || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="export-hint error" role="alert">
              {error}
            </p>
          )}
        </div>

        <footer className="sheet-f export-f">
          {activeSheet && (
            <button
              className="btn primary"
              onClick={() => void submit()}
              disabled={!hasNameCol || contacts.length === 0 || importing}
            >
              <Icon name="upload" size={16} />
              {importing ? "正在导入…" : `确认导入（${contacts.length} 条）`}
            </button>
          )}
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            取消
          </button>
        </footer>
      </div>
    </div>
  );
}
