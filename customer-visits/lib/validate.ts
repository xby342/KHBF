import { STAGES, type Stage, type VisitInput } from "./types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export class ValidationError extends Error {}

function str(value: unknown, field: string, max: number, required = false): string {
  if (value === undefined || value === null) {
    if (required) throw new ValidationError(`${field}不能为空`);
    return "";
  }
  if (typeof value !== "string") throw new ValidationError(`${field}格式不正确`);
  const v = value.trim();
  if (required && v === "") throw new ValidationError(`${field}不能为空`);
  if (v.length > max) throw new ValidationError(`${field}过长（最多 ${max} 字）`);
  return v;
}

function isRealDate(s: string): boolean {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseVisitInput(body: unknown, base?: VisitInput): VisitInput {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ValidationError("请求内容格式不正确");
  }
  const raw = { ...(base ?? {}), ...(body as Record<string, unknown>) } as Record<string, unknown>;

  const visitAt = str(raw.visitAt, "拜访时间", 16, true);
  if (!DATETIME_RE.test(visitAt) || !isRealDate(visitAt)) throw new ValidationError("拜访时间格式不正确");

  const followUpDate = str(raw.followUpDate, "跟进日期", 10);
  if (followUpDate !== "" && (!DATE_RE.test(followUpDate) || !isRealDate(followUpDate))) {
    throw new ValidationError("跟进日期格式不正确");
  }

  const stage = raw.stage ?? "初步接触";
  if (typeof stage !== "string" || !(STAGES as readonly string[]).includes(stage)) {
    throw new ValidationError("商机阶段不正确");
  }

  const amount = raw.amount === "" || raw.amount === undefined || raw.amount === null ? 0 : Number(raw.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1e12) throw new ValidationError("预计金额不正确");

  const tagsRaw = raw.tags ?? [];
  if (!Array.isArray(tagsRaw) || tagsRaw.length > 20) throw new ValidationError("标签最多 20 个");
  const tags = Array.from(
    new Set(tagsRaw.map((t) => str(t, "标签", 20).replace(/[,，]/g, " ").trim()).filter((t) => t !== "")),
  );

  return {
    customer: str(raw.customer, "客户名称", 100, true),
    contact: str(raw.contact, "联系人", 100),
    visitAt,
    location: str(raw.location, "地点", 200),
    purpose: str(raw.purpose, "拜访目的", 2000),
    keyPoints: str(raw.keyPoints, "沟通要点", 5000),
    needs: str(raw.needs, "客户需求/痛点", 5000),
    conclusion: str(raw.conclusion, "结论", 5000),
    nextActions: str(raw.nextActions, "下一步行动", 5000),
    followUpDate,
    followUpDone: raw.followUpDone === true,
    stage: stage as Stage,
    amount: Math.round(amount * 100) / 100,
    tags,
  };
}
