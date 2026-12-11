import { randomUUID } from "node:crypto";
import { sql } from "./db";
import type { Viewer, WriteResult } from "./server";
import type { Contact, ContactInput } from "./types";

const contactColumns = (canEditParam: string) => `
  id, company, name, title, department, phone, email, wechat, notes,
  created_by_name as "createdByName",
  (created_by = ${canEditParam}) as "canEdit",
  to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "updatedAt"
`;

const MAX_CONTACT_ROWS = 5000;
const MAX_CONTACTS = 20000;
export const MAX_IMPORT_BATCH = 2000;

export async function listContacts(viewerSub: string): Promise<Contact[]> {
  return sql<Contact>(
    `select ${contactColumns("$1")} from contacts order by company asc, name asc, updated_at desc limit ${MAX_CONTACT_ROWS}`,
    [viewerSub],
  );
}

export async function getContact(id: string, viewerSub: string): Promise<Contact | undefined> {
  return (await sql<Contact>(`select ${contactColumns("$2")} from contacts where id = $1`, [id, viewerSub]))[0];
}

export async function countContacts(): Promise<number> {
  const rows = await sql<{ n: string }>("select count(*)::text as n from contacts");
  return Number(rows[0]?.n ?? 0);
}

export async function assertContactCapacity(extra = 1): Promise<boolean> {
  return (await countContacts()) + extra <= MAX_CONTACTS;
}

const INSERT_COLS = `id, company, name, title, department, phone, email, wechat, notes, created_by, created_by_name`;

function insertParams(input: ContactInput, viewer: Viewer): unknown[] {
  return [
    randomUUID(),
    input.company,
    input.name,
    input.title,
    input.department,
    input.phone,
    input.email,
    input.wechat,
    input.notes,
    viewer.sub,
    viewer.name,
  ];
}

const placeholders = (offset: number) => {
  const n = (i: number) => `$${offset + i}`;
  return `(${n(1)},${n(2)},${n(3)},${n(4)},${n(5)},${n(6)},${n(7)},${n(8)},${n(9)},${n(10)},${n(11)})`;
};

export async function insertContact(input: ContactInput, viewer: Viewer): Promise<Contact> {
  const rows = await sql<Contact>(
    `insert into contacts (${INSERT_COLS}) values ${placeholders(0)} returning ${contactColumns("$10")}`,
    insertParams(input, viewer),
  );
  return rows[0];
}

function dedupeKey(c: { company: string; name: string; phone: string; email: string }): string {
  return [c.company.trim().toLowerCase(), c.name.trim().toLowerCase(), c.phone.trim(), c.email.trim().toLowerCase()].join("\0");
}

export async function importContacts(
  inputs: ContactInput[],
  viewer: Viewer,
  skipDuplicates: boolean,
): Promise<{ added: number; skipped: number }> {
  const existing = new Set<string>();
  if (skipDuplicates) {
    const rows = await sql<{ company: string; name: string; phone: string; email: string }>(
      "select company, name, phone, email from contacts",
    );
    for (const r of rows) existing.add(dedupeKey(r));
  }

  const toInsert: ContactInput[] = [];
  let skipped = 0;
  for (const item of inputs) {
    const key = dedupeKey(item);
    if (skipDuplicates && existing.has(key)) {
      skipped++;
      continue;
    }
    if (skipDuplicates) existing.add(key);
    toInsert.push(item);
  }

  if (toInsert.length === 0) return { added: 0, skipped };
  if (!(await assertContactCapacity(toInsert.length))) {
    throw new Error("联系人数量已达上限");
  }

  const CHUNK = 200;
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    const slice = toInsert.slice(i, i + CHUNK);
    const params = slice.flatMap((item) => insertParams(item, viewer));
    const values = slice.map((_, idx) => placeholders(idx * 11)).join(",");
    await sql(`insert into contacts (${INSERT_COLS}) values ${values}`, params);
  }
  return { added: toInsert.length, skipped };
}

async function denial(id: string): Promise<{ ok: false; status: 403 | 404 }> {
  const exists = await sql("select 1 from contacts where id = $1", [id]);
  return { ok: false, status: exists.length ? 403 : 404 };
}

export async function updateContact(id: string, input: ContactInput, viewer: Viewer): Promise<WriteResult<Contact>> {
  const rows = await sql<Contact>(
    `update contacts set company=$2, name=$3, title=$4, department=$5, phone=$6, email=$7, wechat=$8, notes=$9, updated_at=now()
     where id=$1 and created_by=$10
     returning ${contactColumns("$10")}`,
    [id, input.company, input.name, input.title, input.department, input.phone, input.email, input.wechat, input.notes, viewer.sub],
  );
  return rows[0] ? { ok: true, value: rows[0] } : denial(id);
}

export async function deleteContact(id: string, viewer: Viewer): Promise<WriteResult<true>> {
  const rows = await sql<{ id: string }>("delete from contacts where id = $1 and created_by = $2 returning id", [
    id,
    viewer.sub,
  ]);
  return rows.length ? { ok: true, value: true } : denial(id);
}

export function toContactInput(c: Contact): ContactInput {
  return {
    company: c.company,
    name: c.name,
    title: c.title,
    department: c.department,
    phone: c.phone,
    email: c.email,
    wechat: c.wechat,
    notes: c.notes,
  };
}
