import { todayStr } from "../../../../lib/dates";
import { SAMPLE_COUNT, assertCapacity, clearSamples, countSamples, guard, insertSamples, json } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  if ((await countSamples()) > 0) return json({ error: "示例数据已存在，如需重新载入请先清除" }, 409);
  if (!(await assertCapacity(SAMPLE_COUNT))) return json({ error: "记录数量已达上限，无法载入示例数据" }, 409);
  const added = await insertSamples(viewer, todayStr());
  return json({ added });
}

export async function DELETE(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  return json({ removed: await clearSamples() });
}
