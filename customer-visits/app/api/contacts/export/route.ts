import writeXlsxFile from "write-excel-file/node";
import { CONTACT_EXPORT_HEADERS, contactExportRow, contactsToCsv, filterAndSortContacts } from "../../../../lib/contactExport";
import { listContacts } from "../../../../lib/contactServer";
import { safeText } from "../../../../lib/export";
import { guard, json } from "../../../../lib/server";

export const dynamic = "force-dynamic";

const WIDTHS = [24, 14, 18, 16, 18, 28, 16, 36];

export async function GET(request: Request) {
  const viewer = await guard(request, false);
  if (viewer instanceof Response) return viewer;
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const scope = url.searchParams.get("scope") === "filter" ? "filter" : "all";
  const company = scope === "filter" ? (url.searchParams.get("company") ?? "").slice(0, 120) : "";
  const q = scope === "filter" ? (url.searchParams.get("q") ?? "").slice(0, 200) : "";

  const all = await listContacts(viewer.sub);
  const contacts = filterAndSortContacts(all, { company, q });
  if (contacts.length === 0) {
    return json({ error: scope === "filter" ? "当前筛选条件下没有联系人" : "通讯录中暂无联系人" }, 404);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const label = company && company !== "__empty__" ? `${company}-${stamp}` : stamp;
  const base = `联系通讯录-${label}`;
  const disposition = (ext: string) =>
    `attachment; filename="contacts-${stamp}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${base}.${ext}`)}`;

  if (format === "csv") {
    return new Response(contactsToCsv(contacts), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": disposition("csv"),
        "cache-control": "private, no-store",
      },
    });
  }

  const header = CONTACT_EXPORT_HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const, backgroundColor: "#E0E7FF" }));
  const rows = contacts.map((c) => contactExportRow(c).map((cell) => ({ value: safeText(cell), type: String })));
  const buffer = await writeXlsxFile([header, ...rows], {
    columns: WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
    sheet: "联系通讯录",
  } as never).toBuffer();
  return new Response(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": disposition("xlsx"),
      "cache-control": "private, no-store",
    },
  });
}
