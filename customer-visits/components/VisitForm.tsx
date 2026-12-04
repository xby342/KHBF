"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fmtMoney } from "../lib/dates";
import { visitSummary } from "../lib/summary";
import { STAGES, STAGE_COLORS, emptyInput, type Visit, type VisitInput } from "../lib/types";
import { Icon } from "./ui";

interface Props {
  visit: Visit | null;
  initialTab: "edit" | "summary";
  customers: string[];
  tagOptions: string[];
  onCreate: (input: VisitInput) => Promise<boolean>;
  onUpdate: (id: string, input: VisitInput) => Promise<boolean>;
  onDelete: (v: Visit) => void;
  onClose: () => void;
  onToast: (m: string) => void;
}

const pick = (v: Visit): VisitInput => ({
  customer: v.customer,
  contact: v.contact,
  visitAt: v.visitAt,
  location: v.location,
  purpose: v.purpose,
  keyPoints: v.keyPoints,
  needs: v.needs,
  conclusion: v.conclusion,
  nextActions: v.nextActions,
  followUpDate: v.followUpDate,
  followUpDone: v.followUpDone,
  stage: v.stage,
  amount: v.amount,
  tags: v.tags,
});

export default function VisitForm({ visit, initialTab, customers, tagOptions, onCreate, onUpdate, onDelete, onClose, onToast }: Props) {
  const isNew = visit === null;
  const readOnly = visit !== null && !visit.canEdit;
  const [form, setForm] = useState<VisitInput>(() => (visit ? pick(visit) : emptyInput()));
  const [tab, setTab] = useState(initialTab);
  const [tagText, setTagText] = useState("");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const saved = useRef(JSON.stringify(visit ? pick(visit) : form));
  const latest = useRef(form);
  latest.current = form;

  const set = <K extends keyof VisitInput>(k: K, v: VisitInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.customer.trim() !== "" && form.visitAt !== "";
  const summary = useMemo(() => visitSummary(form), [form]);

  const save = useCallback(async () => {
    const snapshot = latest.current;
    if (!visit || readOnly || snapshot.customer.trim() === "" || !snapshot.visitAt) return true;
    const json = JSON.stringify(snapshot);
    if (json === saved.current) return true;
    setStatus("saving");
    const ok = await onUpdate(visit.id, snapshot);
    if (ok) saved.current = json;
    setStatus(ok ? "saved" : "error");
    return ok;
  }, [visit, readOnly, onUpdate]);

  useEffect(() => {
    if (isNew || readOnly) return;
    if (JSON.stringify(form) === saved.current) return;
    const t = setTimeout(() => void save(), 800);
    return () => clearTimeout(t);
  }, [form, isNew, readOnly, save]);

  const close = async () => {
    if (!isNew && !(await save())) {
      onToast("有改动未能保存，请检查网络后重试");
      return;
    }
    onClose();
  };

  const submitNew = async () => {
    setTouched(true);
    if (!valid) return;
    setBusy(true);
    const ok = await onCreate(form);
    setBusy(false);
    if (ok) onClose();
  };

  const addTag = (raw: string) => {
    const parts = raw.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    set("tags", Array.from(new Set([...form.tags, ...parts])).slice(0, 20));
    setTagText("");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      onToast("摘要已复制");
    } catch {
      onToast("复制失败，请手动选择文字复制");
    }
  };

  return (
    <div className="modal-root" role="dialog" aria-modal="true" aria-label={isNew ? "新增拜访" : "编辑拜访"}>
      <div className="scrim dim" onClick={() => void close()} />
      <div className="sheet">
        <header className="sheet-h">
          <div>
            <h2>{isNew ? "新增拜访记录" : "拜访记录"}</h2>
            {readOnly ? (
              <span className="save-state">仅创建者{visit.createdByName ? `（${visit.createdByName}）` : ""}可修改，当前为只读</span>
            ) : !isNew && (
              <span className={`save-state ${status}`}>
                {status === "saving" ? "保存中…" : status === "error" ? "保存失败，将自动重试" : status === "saved" ? "已自动保存" : "修改后自动保存"}
              </span>
            )}
          </div>
          <button className="icon-btn" onClick={() => void close()} aria-label="关闭">
            <Icon name="close" />
          </button>
        </header>

        <div className="seg sheet-tabs">
          <button className={tab === "edit" ? "on" : ""} onClick={() => setTab("edit")}>
            填写内容
          </button>
          <button className={tab === "summary" ? "on" : ""} onClick={() => setTab("summary")}>
            自动摘要
          </button>
        </div>

        <div className="sheet-body">
          {tab === "summary" ? (
            <div>
              <pre className="summary-text">{summary}</pre>
              <button className="btn ghost" onClick={copy}>
                <Icon name="copy" size={16} /> 复制摘要
              </button>
              <p className="muted small">摘要根据左侧填写的内容实时生成，可直接复制到周报或邮件。</p>
            </div>
          ) : (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                if (isNew) void submitNew();
              }}
            >
              <fieldset className="form-fields" disabled={readOnly}>
              <div className="grid2">
                <label className={touched && !form.customer.trim() ? "err" : ""}>
                  <span>客户名称 *</span>
                  <input list="customer-list" value={form.customer} maxLength={100} onChange={(e) => set("customer", e.target.value)} placeholder="如：某某科技有限公司" autoFocus={isNew} />
                  <datalist id="customer-list">
                    {customers.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>
                <label>
                  <span>联系人</span>
                  <input value={form.contact} maxLength={100} onChange={(e) => set("contact", e.target.value)} placeholder="姓名 / 职务" />
                </label>
                <label>
                  <span>拜访日期时间 *</span>
                  <input type="datetime-local" value={form.visitAt} onChange={(e) => set("visitAt", e.target.value)} />
                </label>
                <label>
                  <span>地点</span>
                  <input value={form.location} maxLength={200} onChange={(e) => set("location", e.target.value)} placeholder="线下地址或“线上会议”" />
                </label>
              </div>

              <label>
                <span>拜访目的</span>
                <textarea rows={2} value={form.purpose} maxLength={2000} onChange={(e) => set("purpose", e.target.value)} />
              </label>
              <label>
                <span>沟通要点</span>
                <textarea rows={4} value={form.keyPoints} maxLength={5000} onChange={(e) => set("keyPoints", e.target.value)} />
              </label>
              <label>
                <span>客户需求 / 痛点</span>
                <textarea rows={3} value={form.needs} maxLength={5000} onChange={(e) => set("needs", e.target.value)} />
              </label>
              <label>
                <span>结论</span>
                <textarea rows={2} value={form.conclusion} maxLength={5000} onChange={(e) => set("conclusion", e.target.value)} />
              </label>
              <label>
                <span>下一步行动</span>
                <textarea rows={2} value={form.nextActions} maxLength={5000} onChange={(e) => set("nextActions", e.target.value)} />
              </label>

              <div className="grid2">
                <label>
                  <span>跟进日期</span>
                  <input type="date" value={form.followUpDate} onChange={(e) => set("followUpDate", e.target.value)} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={form.followUpDone} disabled={!form.followUpDate} onChange={(e) => set("followUpDone", e.target.checked)} />
                  <span>该跟进已完成</span>
                </label>
              </div>

              <div className="field">
                <span>商机阶段</span>
                <div className="chips">
                  {STAGES.map((s) => (
                    <button
                      type="button"
                      key={s}
                      className={`chip ${form.stage === s ? "on" : ""}`}
                      style={form.stage === s ? { background: STAGE_COLORS[s], borderColor: STAGE_COLORS[s], color: "#fff" } : undefined}
                      onClick={() => set("stage", s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <label>
                <span>预计金额（元）{form.amount > 0 ? ` · ${fmtMoney(form.amount)}` : ""}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={1000}
                  value={form.amount === 0 ? "" : form.amount}
                  placeholder="0"
                  onChange={(e) => set("amount", e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)))}
                />
              </label>

              <div className="field">
                <span>标签</span>
                <div className="taginput">
                  {form.tags.map((t) => (
                    <span className="tag removable" key={t}>
                      {t}
                      <button type="button" aria-label={`移除标签 ${t}`} onClick={() => set("tags", form.tags.filter((x) => x !== t))}>
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    list="tag-list"
                    value={tagText}
                    maxLength={20}
                    placeholder={form.tags.length ? "" : "输入后回车添加，如：重点客户"}
                    onChange={(e) => (/[,，]$/.test(e.target.value) ? addTag(e.target.value) : setTagText(e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag(tagText);
                      } else if (e.key === "Backspace" && !tagText && form.tags.length) {
                        set("tags", form.tags.slice(0, -1));
                      }
                    }}
                    onBlur={() => addTag(tagText)}
                  />
                  <datalist id="tag-list">
                    {tagOptions.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
              </div>
              </fieldset>
            </form>
          )}
        </div>

        <footer className="sheet-f">
          {!isNew && visit && !readOnly && (
            <button className="btn ghost danger" onClick={() => onDelete(visit)}>
              <Icon name="trash" size={16} /> 删除
            </button>
          )}
          <span className="spacer" />
          {isNew ? (
            <>
              <button className="btn ghost" onClick={onClose}>
                取消
              </button>
              <button className="btn primary" onClick={() => void submitNew()} disabled={busy}>
                {busy ? "保存中…" : "保存记录"}
              </button>
            </>
          ) : (
            <button className="btn primary" onClick={() => void close()}>
              完成
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
