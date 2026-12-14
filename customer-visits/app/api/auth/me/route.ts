import { isPasswordAuth, verifySessionRequest } from "../../../../lib/auth";
import { json } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isPasswordAuth()) {
    return json({ authMode: "cursor", authenticated: true });
  }
  const session = verifySessionRequest(request);
  if (!session) return json({ authMode: "password", authenticated: false }, 200);
  return json({ authMode: "password", authenticated: true, user: { name: session.name } }, 200);
}
