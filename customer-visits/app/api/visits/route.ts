import { isPasswordAuth } from "../../../lib/auth";
import { warmDb } from "../../../lib/db";
import { todayStr } from "../../../lib/dates";
import {
  assertCapacity,
  claimInitialSeed,
  guard,
  insertSamples,
  insertVisit,
  json,
  listVisits,
  readJson,
} from "../../../lib/server";
import { parseVisitInput, ValidationError } from "../../../lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  warmDb();
  const viewer = await guard(request, false);
  if (viewer instanceof Response) return viewer;
  let visits = await listVisits(viewer.sub);
  if (visits.length === 0 && (await claimInitialSeed())) {
    await insertSamples(viewer, todayStr());
    visits = await listVisits(viewer.sub);
  }
  return json({ visits, viewer: { name: viewer.name }, authMode: isPasswordAuth() ? "password" : "cursor" });
}

export async function POST(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  try {
    if (!(await assertCapacity())) return json({ error: "记录数量已达上限" }, 409);
    const input = parseVisitInput(await readJson(request));
    return json({ visit: await insertVisit(input, viewer) }, 201);
  } catch (e) {
    if (e instanceof ValidationError) return json({ error: e.message }, 400);
    return json({ error: e instanceof Error && e.message.startsWith("请求") ? e.message : "保存失败" }, 400);
  }
}
