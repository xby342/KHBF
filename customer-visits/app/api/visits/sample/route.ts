import { todayStr } from "../../../../lib/dates";
import { clearSamples, guard, insertSamples, json } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  const added = await insertSamples(viewer, todayStr());
  return json({ added });
}

export async function DELETE(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  return json({ removed: await clearSamples() });
}
