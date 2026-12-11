import { deleteContact, getContact, toContactInput, updateContact } from "../../../../lib/contactServer";
import { parseContactInput } from "../../../../lib/contactValidate";
import { guard, json, readJson } from "../../../../lib/server";
import { ValidationError } from "../../../../lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const ID_RE = /^[0-9a-f-]{36}$/;
const NOT_FOUND = "联系人不存在";
const FORBIDDEN = "只能修改或删除自己创建的联系人";

export async function PATCH(request: Request, ctx: Ctx) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return json({ error: NOT_FOUND }, 404);
  try {
    const current = await getContact(id, viewer.sub);
    if (!current) return json({ error: NOT_FOUND }, 404);
    if (!current.canEdit) return json({ error: FORBIDDEN }, 403);
    const input = parseContactInput(await readJson(request), toContactInput(current));
    const r = await updateContact(id, input, viewer);
    if (!r.ok) return json({ error: r.status === 403 ? FORBIDDEN : NOT_FOUND }, r.status);
    return json({ contact: r.value });
  } catch (e) {
    if (e instanceof ValidationError) return json({ error: e.message }, 400);
    return json({ error: e instanceof Error && e.message.startsWith("请求") ? e.message : "保存失败" }, 400);
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return json({ error: NOT_FOUND }, 404);
  const r = await deleteContact(id, viewer);
  if (!r.ok) return json({ error: r.status === 403 ? FORBIDDEN : NOT_FOUND }, r.status);
  return json({ ok: true });
}
