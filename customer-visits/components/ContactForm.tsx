"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyContactInput, type Contact, type ContactInput } from "../lib/types";
import { Icon } from "./ui";

interface Props {
  contact: Contact | null;
  defaultCompany?: string;
  companies: string[];
  onCreate: (input: ContactInput) => Promise<boolean>;
  onUpdate: (id: string, input: ContactInput) => Promise<boolean>;
  onDelete: (c: Contact) => void;
  onClose: () => void;
  onToast: (m: string) => void;
}

const pick = (c: Contact): ContactInput => ({
  company: c.company,
  name: c.name,
  title: c.title,
  department: c.department,
  phone: c.phone,
  email: c.email,
  wechat: c.wechat,
  notes: c.notes,
});

export default function ContactForm({ contact, defaultCompany = "", companies, onCreate, onUpdate, onDelete, onClose, onToast }: Props) {
  const isNew = contact === null;
  const readOnly = contact !== null && !contact.canEdit;
  const [form, setForm] = useState<ContactInput>(() => (contact ? pick(contact) : emptyContactInput(defaultCompany)));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const saved = useRef(JSON.stringify(contact ? pick(contact) : form));
  const latest = useRef(form);
  latest.current = form;

  const set = <K extends keyof ContactInput>(k: K, v: ContactInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.name.trim() !== "";

  const save = useCallback(async () => {
    const snapshot = latest.current;
    if (!contact || readOnly || snapshot.name.trim() === "") return true;
    const json = JSON.stringify(snapshot);
    if (json === saved.current) return true;
    setStatus("saving");
    const ok = await onUpdate(contact.id, snapshot);
    if (ok) saved.current = json;
    setStatus(ok ? "saved" : "error");
    return ok;
  }, [contact, readOnly, onUpdate]);

  useEffect(() => {
    if (isNew || readOnly) return;
    if (JSON.stringify(form) === saved.current) return;
    const t = setTimeout(() => void save(), 800);
    return () => clearTimeout(t);
  }, [form, isNew, readOnly, save]);

  const close = async () => {
    if (!isNew && !readOnly && !(await save())) {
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

  return (
    <div className="modal-root" role="dialog" aria-modal="true" aria-label={isNew ? "新增联系人" : "编辑联系人"}>
      <div className="scrim dim" onClick={() => void close()} />
      <div className="sheet">
        <header className="sheet-h">
          <div>
            <h2>{isNew ? "新增联系人" : "联系人详情"}</h2>
            {readOnly ? (
              <span className="save-state">仅创建者{contact.createdByName ? `（${contact.createdByName}）` : ""}可修改，当前为只读</span>
            ) : (
              !isNew && (
                <span className={`save-state ${status}`}>
                  {status === "saving" ? "保存中…" : status === "error" ? "保存失败，将自动重试" : status === "saved" ? "已自动保存" : "修改后自动保存"}
                </span>
              )
            )}
          </div>
          <button className="icon-btn" onClick={() => void close()} aria-label="关闭">
            <Icon name="close" />
          </button>
        </header>

        <div className="sheet-body">
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (isNew) void submitNew();
            }}
          >
            <fieldset className="form-fields" disabled={readOnly}>
              <div className="grid2">
                <label className={touched && !form.name.trim() ? "err" : ""}>
                  <span>姓名 *</span>
                  <input value={form.name} maxLength={100} onChange={(e) => set("name", e.target.value)} placeholder="如：王明" autoFocus={isNew} />
                </label>
                <label>
                  <span>公司名称</span>
                  <input list="contact-company-list" value={form.company} maxLength={120} onChange={(e) => set("company", e.target.value)} placeholder="如：星河数据中心" />
                  <datalist id="contact-company-list">
                    {companies.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>
              </div>

              <div className="grid2">
                <label>
                  <span>职务</span>
                  <input value={form.title} maxLength={100} onChange={(e) => set("title", e.target.value)} placeholder="如：采购总监" />
                </label>
                <label>
                  <span>部门</span>
                  <input value={form.department} maxLength={100} onChange={(e) => set("department", e.target.value)} placeholder="如：基建部" />
                </label>
              </div>

              <div className="grid2">
                <label>
                  <span>电话 / 手机</span>
                  <input value={form.phone} maxLength={60} onChange={(e) => set("phone", e.target.value)} placeholder="如：13800138000" />
                </label>
                <label>
                  <span>邮箱</span>
                  <input type="email" value={form.email} maxLength={120} onChange={(e) => set("email", e.target.value)} placeholder="如：wang@example.com" />
                </label>
              </div>

              <label>
                <span>微信</span>
                <input value={form.wechat} maxLength={80} onChange={(e) => set("wechat", e.target.value)} placeholder="微信号（选填）" />
              </label>

              <label>
                <span>备注</span>
                <textarea rows={3} value={form.notes} maxLength={1000} onChange={(e) => set("notes", e.target.value)} placeholder="办公地点、沟通偏好、关系说明等" />
              </label>
            </fieldset>
          </form>
        </div>

        <footer className="sheet-f">
          {!isNew && contact && !readOnly && (
            <button className="btn ghost danger" onClick={() => onDelete(contact)}>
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
                {busy ? "保存中…" : "保存联系人"}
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
