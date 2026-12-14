import type { Contact, ContactInput, Visit, VisitInput } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiError("网络连接失败，请检查网络", 0);
  }
  let data: { error?: string } & Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* non-JSON body */
  }
  if (!res.ok) throw new ApiError(data.error ?? `请求失败（${res.status}）`, res.status);
  return data as T;
}

export const api = {
  list: () => call<{ visits: Visit[]; viewer: { name: string }; authMode?: "password" | "cursor" }>("/api/visits"),
  create: (input: VisitInput) =>
    call<{ visit: Visit }>("/api/visits", { method: "POST", body: JSON.stringify(input) }).then((r) => r.visit),
  update: (id: string, patch: Partial<VisitInput>) =>
    call<{ visit: Visit }>(`/api/visits/${id}`, { method: "PATCH", body: JSON.stringify(patch) }).then((r) => r.visit),
  remove: (id: string) => call<{ ok: true }>(`/api/visits/${id}`, { method: "DELETE" }),
  loadSample: () => call<{ added: number }>("/api/visits/sample", { method: "POST", body: "{}" }),
  clearSample: () => call<{ removed: number }>("/api/visits/sample", { method: "DELETE" }),
  logout: () => call<{ ok: true }>("/api/auth/logout", { method: "POST", body: "{}" }),
};

export const contactsApi = {
  list: () => call<{ contacts: Contact[]; viewer: { name: string } }>("/api/contacts"),
  create: (input: ContactInput) =>
    call<{ contact: Contact }>("/api/contacts", { method: "POST", body: JSON.stringify(input) }).then((r) => r.contact),
  update: (id: string, patch: Partial<ContactInput>) =>
    call<{ contact: Contact }>(`/api/contacts/${id}`, { method: "PATCH", body: JSON.stringify(patch) }).then((r) => r.contact),
  remove: (id: string) => call<{ ok: true }>(`/api/contacts/${id}`, { method: "DELETE" }),
  importBatch: (contacts: ContactInput[], skipDuplicates = true) =>
    call<{ added: number; skipped: number }>("/api/contacts/import", {
      method: "POST",
      body: JSON.stringify({ contacts, skipDuplicates }),
    }),
};
