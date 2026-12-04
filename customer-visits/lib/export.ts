import { visitSummary } from "./summary";
import type { Visit } from "./types";

export const EXPORT_HEADERS = [
  "客户名称",
  "联系人",
  "拜访时间",
  "地点",
  "拜访目的",
  "沟通要点",
  "客户需求/痛点",
  "结论",
  "下一步行动",
  "跟进日期",
  "是否已跟进",
  "商机阶段",
  "预计金额(元)",
  "标签",
  "拜访摘要",
] as const;

export function exportRow(v: Visit): (string | number)[] {
  return [
    v.customer,
    v.contact,
    v.visitAt.replace("T", " "),
    v.location,
    v.purpose,
    v.keyPoints,
    v.needs,
    v.conclusion,
    v.nextActions,
    v.followUpDate,
    v.followUpDate ? (v.followUpDone ? "是" : "否") : "",
    v.stage,
    v.amount,
    v.tags.join("、"),
    visitSummary(v),
  ];
}

// 以 = + - @ 开头的文本在 Excel/WPS 中会被当作公式执行，前置单引号以禁用
export function safeText(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function csvCell(v: string | number): string {
  const s = typeof v === "number" ? String(v) : safeText(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(visits: Visit[]): string {
  const rows = [EXPORT_HEADERS as readonly string[], ...visits.map(exportRow)];
  return "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
