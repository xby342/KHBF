import { MAX_IMPORT_BATCH, importContacts } from "../../../../lib/contactServer";
import { parseContactInput } from "../../../../lib/contactValidate";
import { guard, json, readJson } from "../../../../lib/server";
import type { ContactInput } from "../../../../lib/types";
import { ValidationError } from "../../../../lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  try {
    const body = await readJson(request, 1_500_000);
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return json({ error: "请求内容格式不正确" }, 400);
    }
    const raw = body as { contacts?: unknown; skipDuplicates?: unknown };
    if (!Array.isArray(raw.contacts) || raw.contacts.length === 0) {
      return json({ error: "没有可导入的联系人" }, 400);
    }
    if (raw.contacts.length > MAX_IMPORT_BATCH) {
      return json({ error: `单次最多导入 ${MAX_IMPORT_BATCH} 条联系人` }, 400);
    }
    const skipDuplicates = raw.skipDuplicates !== false;
    const valid: ContactInput[] = [];
    for (let i = 0; i < raw.contacts.length; i++) {
      try {
        valid.push(parseContactInput(raw.contacts[i]));
      } catch (e) {
        const msg = e instanceof ValidationError ? e.message : "格式不正确";
        return json({ error: `第 ${i + 1} 条数据有误：${msg}` }, 400);
      }
    }
    const result = await importContacts(valid, viewer, skipDuplicates);
    return json(result, 201);
  } catch (e) {
    if (e instanceof Error && e.message.includes("上限")) return json({ error: e.message }, 409);
    return json({ error: e instanceof Error && e.message.startsWith("请求") ? e.message : "导入失败" }, 400);
  }
}
