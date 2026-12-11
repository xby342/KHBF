"use client";

import { STAGE_COLORS, type Stage } from "../lib/types";

export function StageBadge({ stage }: { stage: Stage }) {
  const c = STAGE_COLORS[stage];
  return (
    <span className="badge" style={{ color: c, background: `${c}1f`, borderColor: `${c}55` }}>
      <i style={{ background: c }} />
      {stage}
    </span>
  );
}

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    plus: "M12 5v14M5 12h14",
    search: "M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM21 21l-4.3-4.3",
    filter: "M3 5h18l-7 8v6l-4-2v-4L3 5z",
    download: "M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3",
    edit: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
    check: "M5 13l4 4L19 7",
    close: "M6 6l12 12M18 6L6 18",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    refresh: "M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4",
    chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
    list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
    doc: "M7 3h7l5 5v13H7V3zM14 3v5h5M10 13h6M10 17h6",
    copy: "M9 9h11v11H9V9zM5 15V4h11",
    bell: "M6 17V11a6 6 0 1 1 12 0v6l2 2H4l2-2zM10 21h4",
    arrow: "M7 10l5 5 5-5",
    sort: "M8 4v16m0 0l-3-3m3 3l3-3M16 20V4m0 0l-3 3m3-3l3 3",
    users: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
    upload: "M12 15V3m0 0l-4 4m4-4l4 4M4 17v3h16v-3",
    building: "M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 9h2m2 0h2M9 13h2m2 0h2",
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name] ?? ""} />
    </svg>
  );
}
