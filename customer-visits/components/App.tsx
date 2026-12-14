"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, contactsApi } from "../lib/api";
import { todayStr } from "../lib/dates";
import { applyFilters, defaultFilters, type Filters, type SortKey } from "../lib/filters";
import type { Contact, ContactInput, Visit, VisitInput } from "../lib/types";
import Dashboard from "./Dashboard";
import FilterBar from "./FilterBar";
import VisitList from "./VisitList";
import { Icon } from "./ui";

const Summary = dynamic(() => import("./Summary"), { ssr: false, loading: () => <div className="card chart-skel" style={{ height: 320 }} aria-hidden /> });
const VisitForm = dynamic(() => import("./VisitForm"), { ssr: false });
const ContactsView = dynamic(() => import("./ContactsView"), { ssr: false, loading: () => <div className="card chart-skel" style={{ height: 320 }} aria-hidden /> });
const ContactForm = dynamic(() => import("./ContactForm"), { ssr: false });

type ListResult = Awaited<ReturnType<typeof api.list>>;
type EarlyResult = { status: number; data: { error?: string } & Partial<ListResult> } | null;

function takeFirstList(): Promise<ListResult> | null {
  if (typeof window === "undefined") return null;
  const w = window as { __cvFirstList?: Promise<EarlyResult> };
  const early = w.__cvFirstList;
  delete w.__cvFirstList;
  if (!early) return api.list();
  return early.then((r) => {
    if (!r) return api.list();
    if (r.status < 200 || r.status >= 300) throw new ApiError(r.data.error ?? `请求失败（${r.status}）`, r.status);
    return r.data as ListResult;
  });
}

let firstList = takeFirstList();
firstList?.catch(() => undefined);

function warmChunks() {
  void import("./VisitForm");
  void import("./Summary");
  void import("./ExportDialog");
  void import("./ContactsView");
}

type Tab = "dashboard" | "records" | "contacts" | "summary";
type Editing = { id: string | null; tab: "edit" | "summary" } | null;
type EditingContact = { id: string | null; defaultCompany?: string } | null;

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "dashboard", label: "数据概览", icon: "chart" },
  { key: "records", label: "拜访记录", icon: "list" },
  { key: "contacts", label: "联系通讯录", icon: "users" },
  { key: "summary", label: "汇总总结", icon: "doc" },
];

export default function App() {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [viewer, setViewer] = useState("");
  const [authMode, setAuthMode] = useState<"password" | "cursor">("cursor");
  const [syncError, setSyncError] = useState("");
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [editing, setEditing] = useState<Editing>(null);
  const [editingContact, setEditingContact] = useState<EditingContact>(null);
  const [toast, setToast] = useState("");
  const [menu, setMenu] = useState(false);
  const pending = useRef(0);
  const contactsLoaded = useRef(false);

  const showToast = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast((cur) => (cur === m ? "" : cur)), 3200);
  }, []);

  // 清除旧版本留下的本地敏感缓存
  useEffect(() => {
    try {
      localStorage.removeItem("customer-visits:cache:v1");
    } catch {
      /* ignore */
    }
  }, []);

  const loadVisits = useCallback(async () => {
    try {
      const pendingFirst = firstList;
      firstList = null;
      const r = await (pendingFirst ?? api.list());
      if (pending.current > 0) return;
      setVisits(r.visits);
      setViewer(r.viewer.name);
      if (r.authMode) setAuthMode(r.authMode);
      setSyncError("");
      setSyncedAt(new Date());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && e.message === "请先登录") {
        window.location.replace("/login");
        return;
      }
      setSyncError(e instanceof Error ? e.message : "同步失败");
    }
  }, []);

  const loadContacts = useCallback(async () => {
    try {
      const r = await contactsApi.list();
      if (pending.current > 0) return;
      contactsLoaded.current = true;
      setContacts(r.contacts);
      if (r.viewer.name) setViewer(r.viewer.name);
      setSyncError("");
      setSyncedAt(new Date());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && e.message === "请先登录") {
        window.location.replace("/login");
        return;
      }
      setSyncError(e instanceof Error ? e.message : "通讯录同步失败");
    }
  }, []);

  const syncAll = useCallback(async () => {
    await loadVisits();
    if (contactsLoaded.current) await loadContacts();
  }, [loadVisits, loadContacts]);

  useEffect(() => {
    if (tab === "contacts" && !contactsLoaded.current) {
      void loadContacts();
    }
  }, [tab, loadContacts]);

  useEffect(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const t = idle ? idle(warmChunks) : window.setTimeout(warmChunks, 1500);
    return () => {
      if (!idle) clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    void loadVisits();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void syncAll();
    }, 15000);
    const onVisible = () => document.visibilityState === "visible" && void syncAll();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [loadVisits, syncAll]);

  const mutate = useCallback(
    async <T,>(fn: () => Promise<T>, errMsg: string): Promise<T | undefined> => {
      pending.current++;
      try {
        return await fn();
      } catch (e) {
        showToast(`${errMsg}：${e instanceof Error ? e.message : "未知错误"}`);
        return undefined;
      } finally {
        pending.current--;
      }
    },
    [showToast],
  );

  const upsert = (v: Visit) => setVisits((cur) => (cur ? (cur.some((x) => x.id === v.id) ? cur.map((x) => (x.id === v.id ? v : x)) : [v, ...cur]) : [v]));
  const upsertContact = (c: Contact) =>
    setContacts((cur) => (cur ? (cur.some((x) => x.id === c.id) ? cur.map((x) => (x.id === c.id ? c : x)) : [c, ...cur]) : [c]));

  const onCreate = useCallback(
    async (input: VisitInput) => {
      const v = await mutate(() => api.create(input), "保存失败");
      if (!v) return false;
      upsert(v);
      setSyncedAt(new Date());
      showToast("已保存并同步");
      return true;
    },
    [mutate, showToast],
  );

  const onUpdate = useCallback(
    async (id: string, input: VisitInput) => {
      const v = await mutate(() => api.update(id, input), "保存失败");
      if (!v) return false;
      upsert(v);
      setSyncedAt(new Date());
      return true;
    },
    [mutate],
  );

  const onMarkDone = useCallback(
    async (id: string) => {
      const v = await mutate(() => api.update(id, { followUpDone: true }), "操作失败");
      if (v) {
        upsert(v);
        showToast("已标记为已跟进");
      }
    },
    [mutate, showToast],
  );

  const onDelete = useCallback(
    async (v: Visit) => {
      if (!window.confirm(`确定删除「${v.customer}」${v.visitAt.slice(0, 10)} 的这条拜访记录吗？此操作无法撤销。`)) return;
      const r = await mutate(() => api.remove(v.id), "删除失败");
      if (r) {
        setVisits((cur) => (cur ? cur.filter((x) => x.id !== v.id) : cur));
        setEditing(null);
        showToast("已删除");
      }
    },
    [mutate, showToast],
  );

  const onCreateContact = useCallback(
    async (input: ContactInput) => {
      const c = await mutate(() => contactsApi.create(input), "保存失败");
      if (!c) return false;
      upsertContact(c);
      setSyncedAt(new Date());
      showToast("联系人已保存并同步");
      return true;
    },
    [mutate, showToast],
  );

  const onUpdateContact = useCallback(
    async (id: string, input: ContactInput) => {
      const c = await mutate(() => contactsApi.update(id, input), "保存失败");
      if (!c) return false;
      upsertContact(c);
      setSyncedAt(new Date());
      return true;
    },
    [mutate],
  );

  const onDeleteContact = useCallback(
    async (c: Contact) => {
      if (!window.confirm(`确定删除联系人「${c.name}」${c.company ? `（${c.company}）` : ""}吗？此操作无法撤销。`)) return;
      const r = await mutate(() => contactsApi.remove(c.id), "删除失败");
      if (r) {
        setContacts((cur) => (cur ? cur.filter((x) => x.id !== c.id) : cur));
        setEditingContact(null);
        showToast("已删除联系人");
      }
    },
    [mutate, showToast],
  );

  const onImportContacts = useCallback(
    async (items: ContactInput[], skipDuplicates: boolean) => {
      const r = await mutate(() => contactsApi.importBatch(items, skipDuplicates), "导入失败");
      if (r) {
        await loadContacts();
        showToast(r.skipped > 0 ? `成功导入 ${r.added} 位联系人，跳过 ${r.skipped} 条重复` : `成功导入 ${r.added} 位联系人`);
      }
      return r;
    },
    [mutate, loadContacts, showToast],
  );

  const onLogout = async () => {
    setMenu(false);
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    window.location.replace("/login");
  };

  const onSample = async (kind: "load" | "clear") => {
    setMenu(false);
    if (kind === "clear" && !window.confirm("确定清除所有示例数据吗？（客户名以“示例·”开头的记录；您自己新增的记录不受影响）")) return;
    const r = await mutate(async () => {
      if (kind === "load") await api.loadSample();
      else await api.clearSample();
      return true;
    }, "操作失败");
    if (r) {
      await loadVisits();
      showToast(kind === "load" ? "已载入示例数据" : "已清除示例数据");
    }
  };

  const all = useMemo(() => visits ?? [], [visits]);
  const allContacts = useMemo(() => contacts ?? [], [contacts]);
  const shown = useMemo(() => applyFilters(all, filters), [all, filters]);
  const customers = useMemo(() => [...new Set(all.map((v) => v.customer))].sort((a, b) => a.localeCompare(b, "zh-CN")), [all]);
  const companies = useMemo(
    () =>
      [...new Set([...allContacts.map((c) => c.company), ...all.map((v) => v.customer)].filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "zh-CN"),
      ),
    [allContacts, all],
  );
  const tagOptions = useMemo(() => [...new Set(all.flatMap((v) => v.tags))], [all]);
  const hasSample = all.some((v) => v.isSample);
  const endDate = useMemo(() => {
    if (filters.to) return filters.to;
    const latest = shown.reduce((m, v) => (v.visitAt > m ? v.visitAt : m), "").slice(0, 10);
    const today = todayStr();
    return latest > today ? latest : today;
  }, [filters.to, shown]);

  const sortBy = (k: SortKey) =>
    setFilters((f) => (f.sortKey === k ? { ...f, sortDir: f.sortDir === "asc" ? "desc" : "asc" } : { ...f, sortKey: k, sortDir: k === "customer" || k === "followUpDate" ? "asc" : "desc" }));

  const editingVisit = editing?.id ? (all.find((v) => v.id === editing.id) ?? null) : null;
  const activeContact = editingContact?.id ? (allContacts.find((c) => c.id === editingContact.id) ?? null) : null;

  const openPrimaryAction = () => {
    if (tab === "contacts") setEditingContact({ id: null });
    else setEditing({ id: null, tab: "edit" });
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">
            <Icon name="doc" size={20} />
          </span>
          <div>
            <h1>客户拜访记录</h1>
            <small className={syncError ? "bad" : ""}>
              {syncError ? (
                <button className="link" onClick={() => void syncAll()}>
                  同步失败 · 点击重试
                </button>
              ) : syncedAt ? (
                `已同步 ${syncedAt.toLocaleTimeString("zh-CN", { hour12: false })}${viewer ? ` · ${viewer}` : ""}`
              ) : (
                "正在同步…"
              )}
            </small>
          </div>
        </div>
        <nav className="tabs" aria-label="主导航">
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
              <Icon name={t.icon} size={16} />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <button className="btn primary" onClick={openPrimaryAction}>
            <Icon name="plus" size={16} />
            <span>{tab === "contacts" ? "新增联系人" : "新增拜访"}</span>
          </button>
          <div className="menu-wrap">
            <button className="icon-btn" onClick={() => setMenu(!menu)} aria-label="更多" aria-expanded={menu}>
              <Icon name="more" />
            </button>
            {menu && (
              <>
                <div className="scrim" onClick={() => setMenu(false)} />
                <div className="menu right" role="menu">
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      void syncAll();
                    }}
                  >
                    立即同步
                  </button>
                  <button role="menuitem" onClick={() => void onSample("load")} disabled={hasSample}>
                    载入示例数据
                  </button>
                  <button role="menuitem" className="danger" onClick={() => void onSample("clear")} disabled={!hasSample}>
                    清除示例数据
                  </button>
                  {authMode === "password" && (
                    <button role="menuitem" className="danger" onClick={() => void onLogout()}>
                      退出登录
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="main">
        {tab === "contacts" ? (
          <ContactsView
            contacts={allContacts}
            loading={contacts === null && !syncError}
            onAdd={(defaultCompany) => setEditingContact({ id: null, defaultCompany })}
            onOpen={(c) => setEditingContact({ id: c.id })}
            onDelete={(c) => void onDeleteContact(c)}
            onImport={onImportContacts}
            onToast={showToast}
          />
        ) : (
          <>
            {hasSample && (
              <div className="banner">
                <span>当前包含示例数据（客户名以“示例·”开头），仅用于展示效果。</span>
                <button className="link" onClick={() => void onSample("clear")}>
                  一键清除示例数据
                </button>
              </div>
            )}

            {visits === null && syncError ? (
              <div className="loading">
                <p>{syncError}</p>
                <button className="btn primary" onClick={() => void loadVisits()}>
                  重试
                </button>
              </div>
            ) : visits === null ? (
              <div className="skeleton" role="status" aria-label="正在加载数据">
                <div className="skel-bar" style={{ height: 52 }} />
                <div className="skel-kpis">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className="skel-bar" style={{ height: 96 }} />
                  ))}
                </div>
                <div className="skel-bar" style={{ height: 300 }} />
              </div>
            ) : (
              <>
                <FilterBar visits={all} filters={filters} onChange={setFilters} shown={shown.length} />
                {tab === "dashboard" && (
                  <Dashboard visits={shown} endDate={endDate} onOpen={(id) => setEditing({ id, tab: "edit" })} onMarkDone={(id) => void onMarkDone(id)} />
                )}
                {tab === "records" && (
                  <VisitList
                    visits={shown}
                    total={all.length}
                    filters={filters}
                    onSort={sortBy}
                    onOpen={(id, t = "edit") => setEditing({ id, tab: t })}
                    onDelete={(v) => void onDelete(v)}
                    onMarkDone={(id) => void onMarkDone(id)}
                    onCreate={() => setEditing({ id: null, tab: "edit" })}
                  />
                )}
                {tab === "summary" && <Summary visits={shown} onToast={showToast} />}
              </>
            )}
          </>
        )}
      </main>

      <nav className="bottomnav" aria-label="底部导航">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
            <Icon name={t.icon} size={20} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <button className="fab" onClick={openPrimaryAction} aria-label={tab === "contacts" ? "新增联系人" : "新增拜访"}>
        <Icon name="plus" size={24} />
      </button>

      {editing && (editing.id === null || editingVisit) && (
        <VisitForm
          key={editing.id ?? "new"}
          visit={editingVisit}
          initialTab={editing.tab}
          customers={customers}
          tagOptions={tagOptions}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onDelete={(v) => void onDelete(v)}
          onClose={() => setEditing(null)}
          onToast={showToast}
        />
      )}

      {editingContact && (editingContact.id === null || activeContact) && (
        <ContactForm
          key={editingContact.id ?? `new-${editingContact.defaultCompany ?? ""}`}
          contact={activeContact}
          defaultCompany={editingContact.defaultCompany}
          companies={companies}
          onCreate={onCreateContact}
          onUpdate={onUpdateContact}
          onDelete={(c) => void onDeleteContact(c)}
          onClose={() => setEditingContact(null)}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
