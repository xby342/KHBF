import { warmDb } from "../../../lib/db";
import { assertContactCapacity, insertContact, listContacts } from "../../../lib/contactServer";
import { parseContactInput } from "../../../lib/contactValidate";
import { guard, json, readJson } from "../../../lib/server";
import { ValidationError } from "../../../lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  warmDb();
  const viewer = await guard(request, false);
  if (viewer instanceof Response) return viewer;
  const contacts = await listContacts(viewer.sub);
  return json({ contacts, viewer: { name: viewer.name } });
}

export async function POST(request: Request) {
  const viewer = await guard(request, true);
  if (viewer instanceof Response) return viewer;
  try {
    if (!(await assertContactCapacity())) return json({ error: "联系人数量已达上限" }, 409);
    const input = parseContactInput(await readJson(request));
    return json({ contact: await insertContact(input, viewer) }, 201);
  } catch (e) {
    if (e instanceof ValidationError) return json({ error: e.message }, 400);
    return json({ error: e instanceof Error && e.message.startsWith("请求") ? e.message : "保存失败" }, 400);
  }
}
