const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

const STAGES = ['初步接触', '需求确认', '方案报价', '商务谈判', '赢单', '流失'];
const SOURCES = ['陌生拜访', '电话/线上开发', '展会/活动', '老客户复购', '其他'];

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function sanitize(r) {
  if (!r || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id)) return null;
  const updatedAt = Number.isFinite(+r.updatedAt) ? Math.max(0, Math.floor(+r.updatedAt)) : 0;
  if (r.deleted) return { id: r.id, deleted: true, updatedAt };
  if (!isDate(r.firstVisit) || !isDate(r.lastVisit)) return null;
  return {
    id: r.id, updatedAt,
    company: str(r.company, 100), contact: str(r.contact, 100), industry: str(r.industry, 100),
    source: SOURCES.includes(r.source) ? r.source : '', sourceNote: str(r.sourceNote, 100),
    stage: STAGES.includes(r.stage) ? r.stage : STAGES[0],
    amount: Number.isFinite(+r.amount) ? +r.amount : 0,
    firstVisit: r.firstVisit, lastVisit: r.lastVisit,
    visits: Number.isFinite(+r.visits) ? Math.max(1, Math.min(100000, Math.floor(+r.visits))) : 1,
    notes: str(r.notes, 4000)
  };
}
