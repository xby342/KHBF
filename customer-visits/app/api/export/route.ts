import writeXlsxFile from "write-excel-file/node";
import { applyFilters, filtersFromParams, sortVisits } from "../../../lib/filters";
import { EXPORT_HEADERS, exportRow, safeText, toCsv } from "../../../lib/export";
import { inRange, rangeFor } from "../../../lib/exportRange";
import { guard, json, listVisits } from "../../../lib/server";

export const dynamic = "force-dynamic";

const WIDTHS = [22, 14, 17, 18, 30, 40, 40, 30, 30, 12, 10, 10, 14, 20, 60];

export async function GET(request: Request) {
  const viewer = await guard(request, false);
  if (viewer instanceof Response) return viewer;
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const scope = url.searchParams.get("scope") ?? "filter";
  const all = await listVisits(viewer.sub);

  let visits = all;
  let nameTag = new Date().toISOString().slice(0, 10);
  let asciiTag = nameTag;
  let emptyMsg = "没有可导出的记录";
  if (scope === "day" || scope === "week" || scope === "year") {
    const range = rangeFor(scope, url.searchParams.get("value") ?? "");
    if (!range) return json({ error: "导出范围不正确，请重新选择日期、周或年份" }, 400);
    visits = sortVisits(
      all.filter((v) => inRange(v.visitAt, range)),
      "visitAt",
      "asc",
    );
    nameTag = range.label;
    asciiTag = range.from === range.to ? range.from : `${range.from}_${range.to}`;
    emptyMsg = `${range.label}没有拜访记录`;
  } else {
    visits = applyFilters(all, filtersFromParams(url.searchParams));
  }
  if (visits.length === 0) return json({ error: emptyMsg }, 404);

  const base = `客户拜访记录-${nameTag}`;
  const disposition = (ext: string) =>
    `attachment; filename="visits-${asciiTag}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${base}.${ext}`)}`;

  if (format === "csv") {
    return new Response(toCsv(visits), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": disposition("csv"),
        "cache-control": "private, no-store",
      },
    });
  }

  const header = EXPORT_HEADERS.map((h) => ({ value: h, fontWeight: "bold" as const, backgroundColor: "#E0E7FF" }));
  const rows = visits.map((v) =>
    exportRow(v).map((cell) =>
      typeof cell === "number" ? { value: cell, type: Number, format: "#,##0.00" } : { value: safeText(cell), type: String },
    ),
  );
  const buffer = await writeXlsxFile([header, ...rows], {
    columns: WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
    sheet: "拜访记录",
  } as never).toBuffer();
  return new Response(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": disposition("xlsx"),
      "cache-control": "private, no-store",
    },
  });
}
