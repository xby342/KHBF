import { deleteVisit, getVisit, guard, json, readJson, toInput, updateVisit } from "../../../../lib/server";
import { parseVisitInput, ValidationError } from "../../../../lib/validate";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const ID_RE = /^[0-9a-f-]{36}$/;

export async function PATCH(request: Request, ctx: Ctx) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return json({ error: "记录不存在" }, 404);
  try {
    const current = await getVisit(id);
    if (!current) return json({ error: "记录不存在" }, 404);
    const input = parseVisitInput(await readJson(request), toInput(current));
    const visit = await updateVisit(id, input);
    return json({ visit });
  } catch (e) {
    if (e instanceof ValidationError) return json({ error: e.message }, 400);
    return json({ error: e instanceof Error && e.message.startsWith("请求") ? e.message : "保存失败" }, 400);
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return json({ error: "记录不存在" }, 404);
  const ok = await deleteVisit(id);
  return ok ? json({ ok: true }) : json({ error: "记录不存在" }, 404);
}
