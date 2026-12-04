import { deleteVisit, getVisit, guard, json, readJson, toInput, updateVisit } from "../../../../lib/server";
import { parseVisitInput, ValidationError } from "../../../../lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const ID_RE = /^[0-9a-f-]{36}$/;
const NOT_FOUND = "记录不存在";
const FORBIDDEN = "只能修改或删除自己创建的记录";

export async function PATCH(request: Request, ctx: Ctx) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return json({ error: NOT_FOUND }, 404);
  try {
    const current = await getVisit(id, viewer.sub);
    if (!current) return json({ error: NOT_FOUND }, 404);
    if (!current.canEdit) return json({ error: FORBIDDEN }, 403);
    const input = parseVisitInput(await readJson(request), toInput(current));
    const r = await updateVisit(id, input, viewer);
    if (!r.ok) return json({ error: r.status === 403 ? FORBIDDEN : NOT_FOUND }, r.status);
    return json({ visit: r.value });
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
  const r = await deleteVisit(id, viewer);
  if (!r.ok) return json({ error: r.status === 403 ? FORBIDDEN : NOT_FOUND }, r.status);
  return json({ ok: true });
}
