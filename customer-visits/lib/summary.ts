import { diffDays, fmtMoney, todayStr } from "./dates";
import { computeGroups, computeKpis, computeRanking, computeStages, type GroupBy } from "./stats";
import type { Visit, VisitInput } from "./types";

const clip = (s: string, n = 120) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

export function visitSummary(v: VisitInput, today: string = todayStr()): string {
  if (!v.customer.trim()) return "填写客户名称和拜访内容后，这里会自动生成本次拜访摘要。";
  const when = v.visitAt.replace("T", " ");
  const lines: string[] = [];
  let head = `${when}${v.location ? `在${v.location}` : ""}拜访客户「${v.customer}」`;
  if (v.contact) head += `，对接联系人${v.contact}`;
  head += "。";
  lines.push(head);
  if (v.purpose) lines.push(`目的：${clip(v.purpose)}`);
  if (v.keyPoints) lines.push(`沟通要点：${clip(v.keyPoints, 200)}`);
  if (v.needs) lines.push(`客户需求/痛点：${clip(v.needs, 200)}`);
  if (v.conclusion) lines.push(`结论：${clip(v.conclusion, 200)}`);
  if (v.nextActions) lines.push(`下一步：${clip(v.nextActions, 200)}`);
  let tail = `当前商机阶段为「${v.stage}」`;
  if (v.amount > 0) tail += `，预计金额${fmtMoney(v.amount)}`;
  tail += "。";
  if (v.followUpDate) {
    if (v.followUpDone) tail += `已于计划日期${v.followUpDate}完成跟进。`;
    else {
      const d = diffDays(v.followUpDate, today);
      tail += `计划${v.followUpDate}跟进（${d < 0 ? `已逾期 ${-d} 天` : d === 0 ? "就是今天" : `还有 ${d} 天`}）。`;
    }
  }
  lines.push(tail);
  if (v.tags.length) lines.push(`标签：${v.tags.join("、")}`);
  return lines.join("\n");
}

const BY_LABEL: Record<GroupBy, string> = { month: "月份", week: "周", customer: "客户", stage: "商机阶段" };

export function overallSummary(visits: Visit[], by: GroupBy, today: string = todayStr()): string {
  if (visits.length === 0) return "当前筛选条件下暂无拜访记录。";
  const k = computeKpis(visits, today);
  const dates = visits.map((v) => v.visitAt.slice(0, 10)).sort();
  const lines: string[] = [];
  lines.push(
    `统计区间 ${dates[0]} 至 ${dates[dates.length - 1]}，共拜访 ${k.total} 次，覆盖 ${k.customers} 位客户。`,
  );
  const top = computeRanking(visits, 3);
  if (top.length) {
    lines.push(`拜访最频繁的客户：${top.map((t) => `${t.customer}（${t.count} 次）`).join("、")}。`);
  }
  const stages = computeStages(visits).filter((s) => s.count > 0);
  if (stages.length) {
    lines.push(`按客户最新进展统计，商机阶段分布：${stages.map((s) => `${s.stage} ${s.count} 家`).join("，")}。`);
  }
  lines.push(
    `在谈商机预计金额 ${fmtMoney(k.pipelineAmount)}，已赢单 ${fmtMoney(k.wonAmount)}。`,
  );
  if (k.overdue || k.dueSoon) {
    lines.push(`待跟进：${k.overdue} 条已逾期，${k.dueSoon} 条将在 7 天内到期，请优先处理。`);
  } else {
    lines.push("目前没有逾期或即将到期的待跟进事项。");
  }
  const rows = computeGroups(visits, by);
  lines.push("");
  lines.push(`按${BY_LABEL[by]}汇总：`);
  for (const r of rows.slice(0, 20)) {
    lines.push(
      `· ${r.label}：${r.count} 次拜访，${r.customers} 位客户，预计金额 ${fmtMoney(r.amount)}${r.pending ? `，待跟进 ${r.pending} 条` : ""}`,
    );
  }
  if (rows.length > 20) lines.push(`…… 其余 ${rows.length - 20} 项见上方表格`);
  return lines.join("\n");
}
