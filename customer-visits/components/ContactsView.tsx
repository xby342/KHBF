"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { filterAndSortContacts } from "../lib/contactExport";
import type { Contact, ContactInput } from "../lib/types";
import { Icon } from "./ui";

const ContactImportDialog = dynamic(() => import("./ContactImportDialog"), { ssr: false });
const ContactExportDialog = dynamic(() => import("./ContactExportDialog"), { ssr: false });

interface Props {
  contacts: Contact[];
  loading: boolean;
  onAdd: (defaultCompany?: string) => void;
  onOpen: (c: Contact) => void;
  onDelete: (c: Contact) => void;
  onImport: (contacts: ContactInput[], skipDuplicates: boolean) => Promise<{ added: number; skipped: number } | undefined>;
  onToast: (m: string) => void;
}

export default function ContactsView({ contacts, loading, onAdd, onOpen, onDelete, onImport, onToast }: Props) {
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const companyCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of contacts) {
      const key = c.company || "__empty__";
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => {
      if (a[0] === "__empty__") return 1;
      if (b[0] === "__empty__") return -1;
      return a[0].localeCompare(b[0], "zh-CN");
    });
  }, [contacts]);

  const shown = useMemo(() => filterAndSortContacts(contacts, { company, q }), [contacts, company, q]);

  const groups = useMemo(() => {
    const map = new Map<string, Contact[]>();
    for (const c of shown) {
      const label = c.company || "未填写公司";
      const list = map.get(label);
      if (list) list.push(c);
      else map.set(label, [c]);
    }
    return [...map.entries()];
  }, [shown]);

  const hasFilter = Boolean(q.trim() || company);

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onToast(`已复制${label}`);
    } catch {
      onToast("复制失败，请手动选中复制");
    }
  };

  if (loading) {
    return (
      <div className="skeleton" role="status" aria-label="正在加载通讯录">
        <div className="skel-bar" style={{ height: 56 }} />
        <div className="skel-bar" style={{ height: 180 }} />
        <div className="skel-bar" style={{ height: 180 }} />
      </div>
    );
  }

  return (
    <div className="contacts-page">
      <section className="filterbar card" aria-label="通讯录搜索与操作">
        <div className="filter-top contacts-top">
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              placeholder="搜索姓名、公司、职务、电话、邮箱…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="搜索联系人"
            />
          </label>
          <select
            className="company-select"
            aria-label="按公司筛选"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          >
            <option value="">全部公司（{companyCounts.length}）</option>
            {companyCounts.map(([key, cnt]) => (
              <option key={key} value={key}>
                {key === "__empty__" ? "未填写公司" : key}（{cnt}）
              </option>
            ))}
          </select>
          <button className="btn ghost" onClick={() => setImportOpen(true)}>
            <Icon name="upload" size={16} />
            <span>导入表格</span>
          </button>
          <button className="btn ghost" onClick={() => setExportOpen(true)} disabled={contacts.length === 0}>
            <Icon name="download" size={16} />
            <span>导出</span>
          </button>
        </div>

        {companyCounts.length > 1 && (
          <div className="company-chips" role="group" aria-label="按公司快速切换">
            <button className={`chip ${company === "" ? "on" : ""}`} onClick={() => setCompany("")}>
              全部 ({contacts.length})
            </button>
            {companyCounts.map(([key, cnt]) => (
              <button
                key={key}
                className={`chip ${company === key ? "on" : ""}`}
                onClick={() => setCompany(company === key ? "" : key)}
              >
                {key === "__empty__" ? "未填写公司" : key} ({cnt})
              </button>
            ))}
          </div>
        )}

        <div className="filter-foot">
          <span>
            显示 <b>{shown.length}</b> / {contacts.length} 位联系人 · {groups.length} 家公司
          </span>
          {hasFilter && (
            <button
              className="link"
              onClick={() => {
                setQ("");
                setCompany("");
              }}
            >
              清除筛选
            </button>
          )}
        </div>
      </section>

      {contacts.length === 0 ? (
        <section className="card empty-box">
          <h3>通讯录暂无联系人</h3>
          <p className="muted">支持一键导入 Excel（.xlsx）或 CSV 通讯录，自动识别公司、职务、姓名、电话与邮箱并按公司分组。</p>
          <div className="empty-actions">
            <button className="btn primary" onClick={() => setImportOpen(true)}>
              <Icon name="upload" size={16} /> 导入表格
            </button>
            <button className="btn" onClick={() => onAdd()}>
              <Icon name="plus" size={16} /> 新增联系人
            </button>
          </div>
        </section>
      ) : shown.length === 0 ? (
        <section className="card empty-box">
          <h3>没有匹配的联系人</h3>
          <p className="muted">试试换个关键词，或清除公司筛选。</p>
        </section>
      ) : (
        <div className="company-groups">
          {groups.map(([groupName, members]) => {
            const isCollapsed = !!collapsed[groupName];
            const realCompany = groupName === "未填写公司" ? "" : groupName;
            return (
              <section key={groupName} className="card company-card">
                <header className="company-card-h">
                  <button
                    className="company-toggle"
                    onClick={() => setCollapsed((m) => ({ ...m, [groupName]: !m[groupName] }))}
                    aria-expanded={!isCollapsed}
                  >
                    <Icon name="building" size={18} />
                    <h3>{groupName}</h3>
                    <span className="count-pill">{members.length} 人</span>
                  </button>
                  <button className="btn ghost sm" onClick={() => onAdd(realCompany)}>
                    <Icon name="plus" size={14} /> 添加
                  </button>
                </header>

                {!isCollapsed && (
                  <>
                    <div className="table-wrap desktop-only">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>姓名</th>
                            <th>职务 / 部门</th>
                            <th>电话</th>
                            <th>邮箱</th>
                            <th>备注</th>
                            <th className="actions-col">操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {members.map((c) => (
                            <tr key={c.id} className="clickable" onClick={() => onOpen(c)}>
                              <td>
                                <b>{c.name}</b>
                                {c.wechat && <div className="sub">微信：{c.wechat}</div>}
                              </td>
                              <td>
                                {c.title || "—"}
                                {c.department && <div className="sub">{c.department}</div>}
                              </td>
                              <td>
                                {c.phone ? (
                                  <button
                                    className="copy-val"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void copyText("电话", c.phone);
                                    }}
                                    title="点击复制电话"
                                  >
                                    <span>{c.phone}</span>
                                    <Icon name="copy" size={13} />
                                  </button>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td>
                                {c.email ? (
                                  <button
                                    className="copy-val"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void copyText("邮箱", c.email);
                                    }}
                                    title="点击复制邮箱"
                                  >
                                    <span>{c.email}</span>
                                    <Icon name="copy" size={13} />
                                  </button>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="notes-cell">{c.notes || "—"}</td>
                              <td className="actions-col" onClick={(e) => e.stopPropagation()}>
                                <div className="row-actions">
                                  <button className="icon-btn" title="编辑" aria-label="编辑" onClick={() => onOpen(c)}>
                                    <Icon name="edit" />
                                  </button>
                                  {c.canEdit && (
                                    <button className="icon-btn danger" title="删除" aria-label="删除" onClick={() => onDelete(c)}>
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

                    <div className="contact-cards mobile-only">
                      {members.map((c) => (
                        <article key={c.id} className="ccard" onClick={() => onOpen(c)}>
                          <div className="ccard-top">
                            <b>{c.name}</b>
                            {(c.title || c.department) && (
                              <span className="ccard-role">{[c.title, c.department].filter(Boolean).join(" · ")}</span>
                            )}
                          </div>
                          <div className="ccard-info" onClick={(e) => e.stopPropagation()}>
                            {c.phone && (
                              <button className="copy-val" onClick={() => void copyText("电话", c.phone)}>
                                <span>电话：{c.phone}</span>
                                <Icon name="copy" size={13} />
                              </button>
                            )}
                            {c.email && (
                              <button className="copy-val" onClick={() => void copyText("邮箱", c.email)}>
                                <span>邮箱：{c.email}</span>
                                <Icon name="copy" size={13} />
                              </button>
                            )}
                            {c.wechat && <span className="ccard-meta">微信：{c.wechat}</span>}
                            {c.notes && <p className="ccard-notes">{c.notes}</p>}
                          </div>
                          <div className="vcard-actions" onClick={(e) => e.stopPropagation()}>
                            <button className="btn ghost sm" onClick={() => onOpen(c)}>
                              <Icon name="edit" size={14} /> {c.canEdit ? "编辑" : "查看"}
                            </button>
                            {c.canEdit && (
                              <button className="btn ghost sm danger" onClick={() => onDelete(c)}>
                                <Icon name="trash" size={14} /> 删除
                              </button>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {importOpen && <ContactImportDialog onImport={onImport} onClose={() => setImportOpen(false)} />}
      {exportOpen && (
        <ContactExportDialog
          total={contacts.length}
          shown={shown.length}
          companyCount={companyCounts.length}
          company={company}
          q={q}
          hasFilter={hasFilter}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
