import { ValidationError } from "./validate";
import type { ContactInput } from "./types";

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

export function parseContactInput(body: unknown, base?: ContactInput): ContactInput {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ValidationError("请求内容格式不正确");
  }
  const raw = { ...(base ?? {}), ...(body as Record<string, unknown>) } as Record<string, unknown>;
  return {
    company: str(raw.company, "公司名称", 120),
    name: str(raw.name, "姓名", 100, true),
    title: str(raw.title, "职务", 100),
    department: str(raw.department, "部门", 100),
    phone: str(raw.phone, "电话", 60),
    email: str(raw.email, "邮箱", 120),
    wechat: str(raw.wechat, "微信", 80),
    notes: str(raw.notes, "备注", 1000),
  };
}
