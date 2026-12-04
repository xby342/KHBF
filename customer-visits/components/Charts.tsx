"use client";

import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtMoney } from "../lib/dates";
import type { computeStages, computeTrend } from "../lib/stats";
import { STAGE_COLORS } from "../lib/types";

const wan = (n: number) => (n >= 1e4 ? `${Math.round(n / 1e4)}万` : String(n));

export function TrendChart({ data: trend, unit }: { data: ReturnType<typeof computeTrend>; unit: "week" | "month" }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
        <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} interval="preserveStartEnd" />
        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
        <Tooltip
          labelFormatter={(_l, p) => (unit === "week" ? `${p?.[0]?.payload?.key ?? ""} 起的一周` : (p?.[0]?.payload?.key ?? ""))}
          contentStyle={{ borderRadius: 10, border: "1px solid #e5e7eb" }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="visits" name="拜访次数" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={32} />
        <Line dataKey="customers" name="拜访客户数" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} type="monotone" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function StagePie({ data: pie }: { data: ReturnType<typeof computeStages> }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={pie} dataKey="count" nameKey="stage" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none">
          {pie.map((s) => (
            <Cell key={s.stage} fill={STAGE_COLORS[s.stage]} />
          ))}
        </Pie>
        <Tooltip formatter={(v, n) => [`${v} 家`, n]} contentStyle={{ borderRadius: 10, border: "1px solid #e5e7eb" }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function StageAmountChart({ data: stages }: { data: ReturnType<typeof computeStages> }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={stages} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
        <XAxis dataKey="stage" tick={{ fontSize: 11 }} tickLine={false} interval={0} />
        <YAxis tickFormatter={wan} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
        <Tooltip formatter={(v) => [fmtMoney(Number(v)), "预计金额"]} contentStyle={{ borderRadius: 10, border: "1px solid #e5e7eb" }} />
        <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={36}>
          {stages.map((s) => (
            <Cell key={s.stage} fill={STAGE_COLORS[s.stage]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
