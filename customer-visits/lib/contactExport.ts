import { safeText } from "./export";
import type { Contact } from "./types";

export const CONTACT_EXPORT_HEADERS = ["公司", "姓名", "职务", "部门", "电话", "邮箱", "微信", "备注"] as const;

export function contactExportRow(c: Contact): string[] {
  return [c.company || "未填写公司", c.name, c.title, c.department, c.phone, c.email, c.wechat, c.notes];
}

function csvCell(v: string): string {
  const s = safeText(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function contactsToCsv(contacts: Contact[]): string {
  const rows = [CONTACT_EXPORT_HEADERS as readonly string[], ...contacts.map(contactExportRow)];
  return "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function filterAndSortContacts(contacts: Contact[], opts: { company?: string; q?: string }): Contact[] {
  const company = (opts.company ?? "").trim();
  const q = (opts.q ?? "").trim().toLowerCase();
  const out = contacts.filter((c) => {
    if (company === "__empty__") {
      if (c.company !== "") return false;
    } else if (company && c.company !== company) {
      return false;
    }
    if (q) {
      const hay = [c.company, c.name, c.title, c.department, c.phone, c.email, c.wechat, c.notes].join("\n").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return out.sort((a, b) => {
    const ca = a.company || "\uffff";
    const cb = b.company || "\uffff";
    const cmp = ca.localeCompare(cb, "zh-CN");
    if (cmp !== 0) return cmp;
    return a.name.localeCompare(b.name, "zh-CN");
  });
}
