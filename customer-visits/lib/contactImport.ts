import type { ContactInput } from "./types";

export type ContactField =
  | ""
  | "company"
  | "name"
  | "title"
  | "department"
  | "phone"
  | "email"
  | "wechat"
  | "contact"
  | "notes";

export const FIELD_OPTIONS: { value: ContactField; label: string }[] = [
  { value: "", label: "忽略此列" },
  { value: "company", label: "公司" },
  { value: "name", label: "姓名（必填）" },
  { value: "title", label: "职务" },
  { value: "department", label: "部门" },
  { value: "phone", label: "电话 / 手机" },
  { value: "email", label: "邮箱" },
  { value: "wechat", label: "微信" },
  { value: "contact", label: "联系方式（自动拆电话/邮箱）" },
  { value: "notes", label: "备注" },
];

export interface ParsedSheet {
  name: string;
  rows: string[][];
}

export interface ColumnDetection {
  index: number;
  header: string;
  samples: string[];
  field: ContactField;
  confidence: "header" | "content" | "none";
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_\-./\\:：()（）【】[\]<>《》*#?？!！,，;；]+/g, "");
}

const EXACT_HEADERS: Record<Exclude<ContactField, "">, string[]> = {
  company: [
    "公司",
    "公司名称",
    "公司名",
    "企业",
    "企业名称",
    "单位",
    "单位名称",
    "机构",
    "机构名称",
    "客户",
    "客户名称",
    "客户公司",
    "所属公司",
    "所在公司",
    "所在单位",
    "组织",
    "company",
    "companyname",
    "corp",
    "corporation",
    "org",
    "organization",
    "enterprise",
    "firm",
    "account",
    "accountname",
    "client",
    "customer",
    "employer",
  ],
  name: [
    "姓名",
    "名字",
    "联系人",
    "联系人姓名",
    "人员",
    "人员姓名",
    "成员",
    "称呼",
    "客户姓名",
    "name",
    "fullname",
    "contactname",
    "person",
    "personname",
    "member",
    "staff",
    "realname",
    "cname",
  ],
  title: [
    "职务",
    "职位",
    "岗位",
    "岗位名称",
    "头衔",
    "职级",
    "角色",
    "职称",
    "身份",
    "title",
    "jobtitle",
    "position",
    "role",
    "post",
    "designation",
    "rank",
    "job",
  ],
  department: ["部门", "所属部门", "科室", "团队", "事业部", "分部", "处室", "dept", "department", "division", "team", "unit", "group"],
  phone: [
    "电话",
    "手机",
    "手机号",
    "手机号码",
    "联系电话",
    "联系手机",
    "移动电话",
    "座机",
    "固话",
    "固定电话",
    "办公电话",
    "直线",
    "分机",
    "号码",
    "tel",
    "telephone",
    "phone",
    "phonenumber",
    "mobile",
    "mobilephone",
    "cell",
    "cellphone",
    "hp",
    "mp",
  ],
  email: ["邮箱", "电子邮箱", "邮件", "电邮", "工作邮箱", "企业邮箱", "邮箱地址", "email", "emailaddress", "mail", "mailaddress"],
  wechat: ["微信", "微信号", "wechat", "wechatid", "weixin", "wx"],
  contact: ["联系方式", "联系信息", "联系", "contact", "contactinfo", "contactway", "contactdetails"],
  notes: ["备注", "说明", "注释", "其他", "补充", "地址", "办公地址", "城市", "note", "notes", "remark", "remarks", "comment", "comments", "memo", "desc", "description", "address"],
};

// 按特异性排序的模糊包含规则（先匹配更具体的词，防止“公司名称”误匹配“name”）
const FUZZY_RULES: { field: Exclude<ContactField, "">; patterns: string[] }[] = [
  { field: "email", patterns: ["邮箱", "邮件", "电邮", "email", "mail"] },
  { field: "wechat", patterns: ["微信", "wechat", "weixin"] },
  { field: "phone", patterns: ["手机", "电话", "座机", "固话", "phone", "mobile", "tel", "cell"] },
  { field: "company", patterns: ["公司", "企业", "单位", "机构", "客户", "company", "org", "corp", "firm", "client", "account"] },
  { field: "department", patterns: ["部门", "科室", "事业部", "团队", "dept", "depart", "division"] },
  { field: "title", patterns: ["职务", "职位", "岗位", "头衔", "职级", "职称", "title", "position", "role", "job"] },
  { field: "contact", patterns: ["联系方式", "联系信息", "contactinfo", "contactway"] },
  { field: "name", patterns: ["姓名", "联系人", "名字", "name", "contact"] },
  { field: "notes", patterns: ["备注", "说明", "地址", "城市", "note", "remark", "comment", "memo", "addr"] },
];

export function matchHeader(raw: string): ContactField {
  const norm = normalizeHeader(raw);
  if (!norm) return "";
  for (const field of Object.keys(EXACT_HEADERS) as Exclude<ContactField, "">[]) {
    if (EXACT_HEADERS[field].includes(norm)) return field;
  }
  for (const rule of FUZZY_RULES) {
    if (rule.patterns.some((p) => norm.includes(p))) return rule.field;
  }
  return "";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_EXTRACT_RE = /[^\s@,;，；/]+@[^\s@,;，；/]+\.[^\s@,;，；/]{2,}/g;
const PHONE_RE = /^(?:\+?\d{1,4}[\s-]?)?(?:1[3-9]\d{9}|0\d{2,3}[\s-]?\d{7,8}|\d{3,4}[\s-]\d{3,4}[\s-]\d{3,4}|\d{7,15})$/;
const PHONE_EXTRACT_RE = /(?:\+?\d{1,4}[\s-]?)?(?:1[3-9]\d{9}|0\d{2,3}[\s-]?\d{7,8}|\d{3,4}-\d{7,8})/g;
const COMPANY_HINT_RE = /(公司|集团|银行|医院|大学|学院|研究所|研究院|中心|工厂|科技|有限|股份|工作室|事务所|co\.?|ltd\.?|inc\.?|corp\.?|llc)/i;
const TITLE_HINT_RE = /(总|经理|总监|主管|主任|院长|部长|工程师|顾问|专员|总裁|董事|合伙人|主席|秘书长|负责人|架构师|ceo|cto|cfo|coo|vp|svp|director|manager|engineer|lead|head|founder|partner)/i;

function inferByContent(samples: string[], taken: Set<ContactField>): ContactField {
  if (samples.length === 0) return "";
  const ratio = (fn: (s: string) => boolean) => samples.filter(fn).length / samples.length;

  if (!taken.has("email") && ratio((s) => EMAIL_RE.test(s)) >= 0.6) return "email";
  if (!taken.has("phone") && ratio((s) => PHONE_RE.test(s.replace(/\s+/g, ""))) >= 0.6) return "phone";
  if (!taken.has("contact") && ratio((s) => EMAIL_EXTRACT_RE.test(s) || PHONE_EXTRACT_RE.test(s)) >= 0.6) {
    EMAIL_EXTRACT_RE.lastIndex = 0;
    PHONE_EXTRACT_RE.lastIndex = 0;
    return "contact";
  }
  if (!taken.has("company") && ratio((s) => COMPANY_HINT_RE.test(s)) >= 0.5) return "company";
  if (!taken.has("title") && ratio((s) => s.length <= 24 && TITLE_HINT_RE.test(s)) >= 0.5) return "title";
  return "";
}

export function detectHeaderRowIndex(rows: string[][]): number {
  const maxScan = Math.min(rows.length, 6);
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < maxScan; i++) {
    const row = rows[i];
    const nonEmpty = row.filter((c) => c.trim() !== "");
    if (nonEmpty.length < 2) continue;
    const hits = row.reduce((acc, cell) => acc + (matchHeader(cell) ? 1 : 0), 0);
    // 偏向匹配表头关键词最多的行
    const score = hits * 10 + Math.min(nonEmpty.length, 8);
    if (hits > 0 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function detectColumns(rows: string[][], headerRowIndex: number, hasHeader: boolean): ColumnDetection[] {
  if (rows.length === 0) return [];
  const dataStart = hasHeader ? headerRowIndex + 1 : 0;
  const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const headerRow = hasHeader ? (rows[headerRowIndex] ?? []) : [];

  const result: ColumnDetection[] = [];
  const taken = new Set<ContactField>();

  // 第一轮：按表头识别
  for (let c = 0; c < colCount; c++) {
    const header = (headerRow[c] ?? "").trim();
    const samples: string[] = [];
    for (let r = dataStart; r < rows.length && samples.length < 20; r++) {
      const v = (rows[r]?.[c] ?? "").trim();
      if (v) samples.push(v);
    }
    if (!header && samples.length === 0) continue;

    let field: ContactField = hasHeader ? matchHeader(header) : "";
    let confidence: ColumnDetection["confidence"] = field ? "header" : "none";

    // 若表头是模糊的“联系方式”，看看内容是否清一色是邮箱或电话
    if (field === "contact" && samples.length > 0) {
      const emailRatio = samples.filter((s) => EMAIL_RE.test(s)).length / samples.length;
      const phoneRatio = samples.filter((s) => PHONE_RE.test(s.replace(/\s+/g, ""))).length / samples.length;
      if (emailRatio >= 0.7 && !taken.has("email")) field = "email";
      else if (phoneRatio >= 0.7 && !taken.has("phone")) field = "phone";
    }

    // 避免两个列同时通过表头抢占唯一主键（允许 phone/notes 多列合并）
    if (field && field !== "phone" && field !== "notes" && taken.has(field)) {
      field = "";
      confidence = "none";
    }
    if (field) taken.add(field);

    result.push({
      index: c,
      header: header || `第 ${c + 1} 列`,
      samples: samples.slice(0, 3),
      field,
      confidence,
    });
  }

  // 第二轮：未识别的列用内容特征推断
  for (const col of result) {
    if (col.field) continue;
    const allSamples: string[] = [];
    for (let r = dataStart; r < rows.length && allSamples.length < 20; r++) {
      const v = (rows[r]?.[col.index] ?? "").trim();
      if (v) allSamples.push(v);
    }
    const guessed = inferByContent(allSamples, taken);
    if (guessed) {
      col.field = guessed;
      col.confidence = "content";
      taken.add(guessed);
    }
  }

  return result;
}

function appendVal(cur: string, next: string, max: number): string {
  const v = next.trim();
  if (!v) return cur;
  if (!cur) return v.slice(0, max);
  if (cur.includes(v)) return cur;
  return `${cur} / ${v}`.slice(0, max);
}

function splitMixedContact(raw: string, out: ContactInput) {
  let rest = raw.trim();
  if (!rest) return;
  const emails = rest.match(EMAIL_EXTRACT_RE) ?? [];
  for (const e of emails) {
    out.email = appendVal(out.email, e, 120);
    rest = rest.replace(e, " ");
  }
  const phones = rest.match(PHONE_EXTRACT_RE) ?? [];
  for (const ph of phones) {
    out.phone = appendVal(out.phone, ph.trim(), 60);
    rest = rest.replace(ph, " ");
  }
  const leftover = rest.replace(/^[\s/,;，；、|:-]+|[\s/,;，；、|:-]+$/g, "").trim();
  if (leftover) {
    if (!out.phone && /\d{5,}/.test(leftover)) out.phone = appendVal(out.phone, leftover, 60);
    else out.notes = appendVal(out.notes, leftover, 1000);
  }
}

export function buildContactsFromRows(
  rows: string[][],
  headerRowIndex: number,
  hasHeader: boolean,
  mapping: Record<number, ContactField>,
): { contacts: ContactInput[]; skippedEmpty: number } {
  const start = hasHeader ? headerRowIndex + 1 : 0;
  const contacts: ContactInput[] = [];
  let skippedEmpty = 0;

  for (let r = start; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => !c.trim())) continue;
    const item: ContactInput = {
      company: "",
      name: "",
      title: "",
      department: "",
      phone: "",
      email: "",
      wechat: "",
      notes: "",
    };
    for (const [idxStr, field] of Object.entries(mapping)) {
      if (!field) continue;
      const val = (row[Number(idxStr)] ?? "").trim();
      if (!val) continue;
      if (field === "contact") {
        splitMixedContact(val, item);
      } else if (field === "company") {
        item.company = appendVal(item.company, val, 120);
      } else if (field === "name") {
        item.name = appendVal(item.name, val, 100);
      } else if (field === "title") {
        item.title = appendVal(item.title, val, 100);
      } else if (field === "department") {
        item.department = appendVal(item.department, val, 100);
      } else if (field === "phone") {
        item.phone = appendVal(item.phone, val, 60);
      } else if (field === "email") {
        item.email = appendVal(item.email, val, 120);
      } else if (field === "wechat") {
        item.wechat = appendVal(item.wechat, val, 80);
      } else if (field === "notes") {
        item.notes = appendVal(item.notes, val, 1000);
      }
    }
    if (!item.name) {
      skippedEmpty++;
      continue;
    }
    contacts.push(item);
  }
  return { contacts, skippedEmpty };
}

export function parseCsvText(text: string): string[][] {
  const clean = text.replace(/^\ufeff/, "");
  // 自动识别分隔符（逗号、制表符、分号）
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  let delim = ",";
  if (!firstLine.includes(",")) {
    if (firstLine.includes("\t")) delim = "\t";
    else if (firstLine.includes(";")) delim = ";";
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    // 防止 11 位手机号出现科学计数法或小数点
    return Number.isInteger(v) ? String(v) : String(v);
  }
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  }
  if (typeof v === "boolean") return v ? "是" : "否";
  return String(v).trim();
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSheet[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv") || file.type.includes("csv") || file.type === "text/plain") {
    const buf = await file.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      text = new TextDecoder("gb18030").decode(buf);
    }
    const rows = parseCsvText(text);
    return [{ name: file.name, rows }];
  }
  if (lower.endsWith(".xlsx")) {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const sheets = await readXlsxFile(file);
    const out: ParsedSheet[] = [];
    for (const sh of sheets) {
      const rows = sh.data
        .map((r) => r.map(cellToString))
        .filter((r) => r.some((c) => c !== ""));
      if (rows.length > 0) out.push({ name: sh.sheet, rows });
    }
    return out;
  }
  throw new Error("仅支持 .xlsx 或 .csv 格式的表格文件");
}
