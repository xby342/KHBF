import { randomUUID } from "node:crypto";
import { requireIdentity } from "../cursor/identity";
import { isPasswordAuth, verifySessionRequest } from "./auth";
import { sql } from "./db";
import { addDays } from "./dates";
import type { Visit, VisitInput } from "./types";

// canEditParam 为占位符（如 "$1"），对应当前访客的 sub：只有创建者可以修改/删除，示例数据所有人可改。
const columns = (canEditParam: string) => `
  id, customer, contact,
  to_char(visit_at, 'YYYY-MM-DD"T"HH24:MI') as "visitAt",
  location, purpose,
  key_points as "keyPoints", needs, conclusion,
  next_actions as "nextActions",
  coalesce(to_char(follow_up_date, 'YYYY-MM-DD'), '') as "followUpDate",
  follow_up_done as "followUpDone",
  stage, amount::float8 as amount, tags,
  is_sample as "isSample",
  created_by_name as "createdByName",
  (created_by = ${canEditParam} or is_sample) as "canEdit",
  to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "updatedAt"
`;

export const NO_STORE = { "cache-control": "private, no-store" };

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export interface Viewer {
  sub: string;
  name: string;
}

export function checkWriteOrigin(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin" && site !== "none") {
    return json({ error: "不允许的跨站请求" }, 403);
  }
  const origin = request.headers.get("origin");
  if (site === null && origin !== null) {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      /* invalid origin */
    }
    if (!host || originHost !== host) return json({ error: "不允许的跨站请求" }, 403);
  }
  const type = request.headers.get("content-type") ?? "";
  const hasBody = request.method === "POST" || request.method === "PATCH";
  if (hasBody && request.headers.get("content-length") !== "0" && !type.includes("application/json")) {
    return json({ error: "请求类型不正确" }, 415);
  }
  return null;
}

// 所有接口都必须先校验访客身份；写操作还要求同源，防止第三方页面借用登录态发起请求（CSRF）。
export async function guard(request: Request, write: boolean): Promise<Viewer | Response> {
  let viewer: Viewer;
  if (isPasswordAuth()) {
    const session = verifySessionRequest(request);
    if (!session) return json({ error: "请先登录", authMode: "password" }, 401);
    viewer = session;
  } else {
    const identity = await requireIdentity(request);
    if (identity instanceof Response) return identity;
    const name = identity.kind === "person" ? identity.name || identity.email : identity.name;
    viewer = { sub: identity.sub, name: name || "" };
  }
  if (write) {
    const csrfErr = checkWriteOrigin(request);
    if (csrfErr) return csrfErr;
  }
  return viewer;
}

export async function readJson(request: Request, maxBytes = 100_000): Promise<unknown> {
  const tooLarge = () => new Error("请求内容过大");
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge();
  let text = "";
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("请求内容不是有效的 JSON");
  }
}

const MAX_ROWS = 5000;
const MAX_VISITS = 20000;

export async function listVisits(viewerSub: string): Promise<Visit[]> {
  return sql<Visit>(`select ${columns("$1")} from visits order by visit_at desc limit ${MAX_ROWS}`, [viewerSub]);
}

export async function getVisit(id: string, viewerSub: string): Promise<Visit | undefined> {
  return (await sql<Visit>(`select ${columns("$2")} from visits where id = $1`, [id, viewerSub]))[0];
}

export async function countVisits(): Promise<number> {
  const rows = await sql<{ n: string }>("select count(*)::text as n from visits");
  return Number(rows[0]?.n ?? 0);
}

const INSERT_COLS = `id, customer, contact, visit_at, location, purpose, key_points, needs, conclusion,
  next_actions, follow_up_date, follow_up_done, stage, amount, tags, is_sample, created_by, created_by_name`;

function insertParams(input: VisitInput, viewer: Viewer, isSample: boolean): unknown[] {
  return [
    randomUUID(),
    input.customer,
    input.contact,
    input.visitAt,
    input.location,
    input.purpose,
    input.keyPoints,
    input.needs,
    input.conclusion,
    input.nextActions,
    input.followUpDate,
    input.followUpDone,
    input.stage,
    input.amount,
    JSON.stringify(input.tags),
    isSample,
    viewer.sub,
    viewer.name,
  ];
}

const placeholders = (offset: number) => {
  const n = (i: number) => `$${offset + i}`;
  return `(${n(1)},${n(2)},${n(3)},${n(4)},${n(5)},${n(6)},${n(7)},${n(8)},${n(9)},${n(10)},nullif(${n(11)},'')::date,${n(12)},${n(13)},${n(14)},${n(15)}::jsonb,${n(16)},${n(17)},${n(18)})`;
};

export async function insertVisit(input: VisitInput, viewer: Viewer): Promise<Visit> {
  const rows = await sql<Visit>(
    `insert into visits (${INSERT_COLS}) values ${placeholders(0)} returning ${columns("$17")}`,
    insertParams(input, viewer, false),
  );
  return rows[0];
}

export type WriteResult<T> = { ok: true; value: T } | { ok: false; status: 403 | 404 };

async function denial(id: string): Promise<{ ok: false; status: 403 | 404 }> {
  const exists = await sql("select 1 from visits where id = $1", [id]);
  return { ok: false, status: exists.length ? 403 : 404 };
}

export async function updateVisit(id: string, input: VisitInput, viewer: Viewer): Promise<WriteResult<Visit>> {
  const rows = await sql<Visit>(
    `update visits set customer=$2, contact=$3, visit_at=$4, location=$5, purpose=$6, key_points=$7, needs=$8,
       conclusion=$9, next_actions=$10, follow_up_date=nullif($11,'')::date, follow_up_done=$12, stage=$13,
       amount=$14, tags=$15::jsonb, updated_at=now()
     where id=$1 and (created_by = $16 or is_sample)
     returning ${columns("$16")}`,
    [
      id,
      input.customer,
      input.contact,
      input.visitAt,
      input.location,
      input.purpose,
      input.keyPoints,
      input.needs,
      input.conclusion,
      input.nextActions,
      input.followUpDate,
      input.followUpDone,
      input.stage,
      input.amount,
      JSON.stringify(input.tags),
      viewer.sub,
    ],
  );
  return rows[0] ? { ok: true, value: rows[0] } : denial(id);
}

export async function deleteVisit(id: string, viewer: Viewer): Promise<WriteResult<true>> {
  const rows = await sql<{ id: string }>(
    "delete from visits where id = $1 and (created_by = $2 or is_sample) returning id",
    [id, viewer.sub],
  );
  return rows.length ? { ok: true, value: true } : denial(id);
}

export async function assertCapacity(extra = 1): Promise<boolean> {
  return (await countVisits()) + extra <= MAX_VISITS;
}

export function toInput(v: Visit): VisitInput {
  return {
    customer: v.customer,
    contact: v.contact,
    visitAt: v.visitAt,
    location: v.location,
    purpose: v.purpose,
    keyPoints: v.keyPoints,
    needs: v.needs,
    conclusion: v.conclusion,
    nextActions: v.nextActions,
    followUpDate: v.followUpDate,
    followUpDone: v.followUpDone,
    stage: v.stage,
    amount: v.amount,
    tags: v.tags,
  };
}

const SAMPLE_DONE_KEY = "sample_seeded";

export async function claimInitialSeed(): Promise<boolean> {
  const rows = await sql(
    "insert into app_meta (key, value) values ($1, 'true') on conflict (key) do nothing returning key",
    [SAMPLE_DONE_KEY],
  );
  return rows.length > 0;
}

export async function clearSamples(): Promise<number> {
  const rows = await sql<{ id: string }>("delete from visits where is_sample = true returning id");
  return rows.length;
}

export async function countSamples(): Promise<number> {
  const rows = await sql<{ n: string }>("select count(*)::text as n from visits where is_sample = true");
  return Number(rows[0]?.n ?? 0);
}

export const SAMPLE_COUNT = 13;

export async function insertSamples(viewer: Viewer, today: string): Promise<number> {
  const d = (offset: number, time: string) => `${addDays(today, offset)}T${time}`;
  const base = { followUpDone: false, amount: 0, tags: [] as string[] };
  const samples: VisitInput[] = [
    {
      ...base,
      customer: "示例·星河数据中心",
      contact: "王总监",
      visitAt: d(-52, "10:00"),
      location: "上海 浦东机房园区",
      purpose: "了解新建机房的供配电与制冷规划，介绍我方 UPS 与精密空调方案。",
      keyPoints: "对方计划明年 Q2 启用二期机房，规划 120 个机柜；关注 PUE 与扩容灵活性。",
      needs: "需要模块化 UPS，支持在线扩容；现有制冷方案能耗偏高。",
      conclusion: "客户有明确采购计划，愿意进一步技术交流。",
      nextActions: "两周内提供模块化 UPS 初步方案与参考案例。",
      followUpDate: addDays(today, -38),
      followUpDone: true,
      stage: "初步接触",
      amount: 0,
      tags: ["数据中心", "示例"],
    },
    {
      ...base,
      customer: "示例·星河数据中心",
      contact: "王总监",
      visitAt: d(-30, "14:30"),
      location: "线上会议",
      purpose: "讲解模块化 UPS 方案并确认技术参数。",
      keyPoints: "对方技术团队对方案总体认可，希望补充 N+1 冗余配置的报价。",
      needs: "需在 6 月前完成交付，提供本地化运维服务。",
      conclusion: "进入方案报价阶段。",
      nextActions: "整理报价单与交付计划，下周发送。",
      followUpDate: addDays(today, -20),
      followUpDone: true,
      stage: "方案报价",
      amount: 3200000,
      tags: ["数据中心", "UPS", "示例"],
    },
    {
      ...base,
      customer: "示例·星河数据中心",
      contact: "王总监、李工",
      visitAt: d(-6, "09:30"),
      location: "上海 浦东机房园区",
      purpose: "商务条款沟通，确认交付周期与付款方式。",
      keyPoints: "对方对价格有一定压力，希望按里程碑付款；交付周期要求 12 周。",
      needs: "分期付款，质保期延长至 5 年。",
      conclusion: "双方就技术方案达成一致，商务条款待内部审批。",
      nextActions: "向内部申请付款方式特批，下周回复客户。",
      followUpDate: addDays(today, 2),
      stage: "商务谈判",
      amount: 3200000,
      tags: ["数据中心", "UPS", "示例"],
    },
    {
      ...base,
      customer: "示例·瑞康医疗集团",
      contact: "陈院长",
      visitAt: d(-41, "15:00"),
      location: "杭州 瑞康总院",
      purpose: "新院区弱电与不间断电源需求调研。",
      keyPoints: "新院区预计年底竣工，手术室与 ICU 对供电连续性要求极高。",
      needs: "医疗级 UPS 与配电监控；要求有三甲医院落地案例。",
      conclusion: "客户认可我方医疗行业经验，需要提供案例清单。",
      nextActions: "发送医疗行业案例并安排参观已投运医院。",
      followUpDate: addDays(today, -30),
      followUpDone: true,
      stage: "需求确认",
      amount: 1500000,
      tags: ["医疗", "示例"],
    },
    {
      ...base,
      customer: "示例·瑞康医疗集团",
      contact: "陈院长、基建部赵主任",
      visitAt: d(-12, "10:30"),
      location: "苏州 参观医院现场",
      purpose: "带客户参观已投运的三甲医院机房。",
      keyPoints: "客户对现场运维与监控平台很满意，询问了设备可靠性与应急预案。",
      needs: "希望增加远程监控与 7x24 响应。",
      conclusion: "客户倾向采用我方方案，招标预计下月启动。",
      nextActions: "准备投标资料与服务承诺书。",
      followUpDate: addDays(today, -1),
      stage: "方案报价",
      amount: 1800000,
      tags: ["医疗", "招标", "示例"],
    },
    {
      ...base,
      customer: "示例·云帆互联网",
      contact: "刘经理",
      visitAt: d(-20, "11:00"),
      location: "深圳 南山办公室",
      purpose: "边缘机房升级项目初次拜访。",
      keyPoints: "全国有 18 个边缘机房，设备老旧，希望统一监控与运维。",
      needs: "统一的集中监控平台；降低运维人力成本。",
      conclusion: "客户有兴趣，需先做一次试点。",
      nextActions: "准备试点方案与成本测算。",
      followUpDate: addDays(today, 5),
      stage: "需求确认",
      amount: 900000,
      tags: ["互联网", "边缘机房", "示例"],
    },
    {
      ...base,
      customer: "示例·云帆互联网",
      contact: "刘经理",
      visitAt: d(-3, "16:00"),
      location: "线上会议",
      purpose: "同步试点方案，确认试点机房。",
      keyPoints: "选定 2 个机房做试点，周期 6 周。",
      needs: "试点期间需提供临时监控设备。",
      conclusion: "客户同意试点，预算待确认。",
      nextActions: "发送试点合作备忘录，协调试点设备。",
      followUpDate: addDays(today, 7),
      stage: "需求确认",
      amount: 900000,
      tags: ["互联网", "边缘机房", "示例"],
    },
    {
      ...base,
      customer: "示例·华辰制造",
      contact: "周厂长",
      visitAt: d(-75, "09:00"),
      location: "苏州 工厂",
      purpose: "工厂配电间节能改造咨询。",
      keyPoints: "厂区停电会造成产线损失，关注电能质量与节能。",
      needs: "电能质量治理，降低峰值用电。",
      conclusion: "客户同时在比较其他供应商。",
      nextActions: "提供节能测算报告。",
      followUpDate: addDays(today, -60),
      followUpDone: true,
      stage: "初步接触",
      amount: 600000,
      tags: ["制造业", "示例"],
    },
    {
      ...base,
      customer: "示例·华辰制造",
      contact: "周厂长",
      visitAt: d(-22, "14:00"),
      location: "苏州 工厂",
      purpose: "反馈节能测算报告，沟通项目预算。",
      keyPoints: "客户内部预算已被其他项目占用，改造推迟到明年。",
      needs: "暂无明确需求。",
      conclusion: "本年度项目搁置，客户选择了本地竞争对手的低价方案。",
      nextActions: "保持联系，明年预算季再跟进。",
      followUpDate: "",
      stage: "输单",
      amount: 600000,
      tags: ["制造业", "价格敏感", "示例"],
    },
    {
      ...base,
      customer: "示例·启明教育",
      contact: "孙主任",
      visitAt: d(-9, "13:30"),
      location: "南京 新校区",
      purpose: "新校区机房建设项目签约后交付确认。",
      keyPoints: "合同已签订，双方确认交付与验收计划。",
      needs: "分阶段验收，提供使用培训。",
      conclusion: "项目已赢单，进入交付阶段。",
      nextActions: "安排项目经理对接并制定验收计划。",
      followUpDate: addDays(today, 10),
      stage: "赢单",
      amount: 780000,
      tags: ["教育", "已签约", "示例"],
    },
    {
      ...base,
      customer: "示例·博远金融",
      contact: "钱主管",
      visitAt: d(-1, "10:00"),
      location: "北京 金融街",
      purpose: "灾备中心供电系统升级的初次沟通。",
      keyPoints: "对方灾备中心设备已使用 8 年，希望评估整体替换方案。",
      needs: "高可用的双路供电；严格的合规与审计要求。",
      conclusion: "客户有升级意向，需要准备合规材料。",
      nextActions: "发送资质与合规说明，约定技术交流会。",
      followUpDate: addDays(today, 0),
      stage: "初步接触",
      amount: 2000000,
      tags: ["金融", "灾备", "示例"],
    },
    {
      ...base,
      customer: "示例·海岳能源",
      contact: "冯工",
      visitAt: d(-4, "15:30"),
      location: "青岛 总部",
      purpose: "光伏电站配套储能供电方案的初次交流。",
      keyPoints: "对方正在规划 3 座电站，关注并网稳定性与交付周期。",
      needs: "需要储能与不间断电源联动的整体方案。",
      conclusion: "有合作意向，待收集电站资料。",
      nextActions: "索取电站规划资料，下周安排技术同事对接。",
      followUpDate: addDays(today, 3),
      stage: "初步接触",
      amount: 1200000,
      tags: ["能源", "示例"],
    },
    {
      ...base,
      customer: "示例·天启物流",
      contact: "韩经理",
      visitAt: d(-15, "10:00"),
      location: "广州 物流园",
      purpose: "分拣中心机房改造需求调研。",
      keyPoints: "分拣中心 24 小时运转，对停机极为敏感。",
      needs: "高可靠不间断电源与远程运维。",
      conclusion: "需求明确，进入方案设计。",
      nextActions: "完成现场勘察并出具方案。",
      followUpDate: addDays(today, 12),
      stage: "需求确认",
      amount: 450000,
      tags: ["物流", "示例"],
    },
  ];
  const params = samples.flatMap((s) => insertParams(s, viewer, true));
  const values = samples.map((_, i) => placeholders(i * 18)).join(",");
  await sql(`insert into visits (${INSERT_COLS}) values ${values}`, params);
  return samples.length;
}
