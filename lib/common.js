const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function sanitize(r) {
  if (!r || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id)) return null;
  const updatedAt = Number.isFinite(+r.updatedAt) ? Math.max(0, Math.floor(+r.updatedAt)) : 0;
  if (r.deleted) return { id: r.id, deleted: true, updatedAt };
  if (!isDate(r.firstVisit) || !isDate(r.lastVisit)) return null;
  return {
    id: r.id, updatedAt,
    company: str(r.company, 100), contact: str(r.contact, 100), industry: str(r.industry, 100),
    source: str(r.source, 50), sourceNote: str(r.sourceNote, 100), stage: str(r.stage, 50),
    amount: Number.isFinite(+r.amount) ? +r.amount : 0,
    firstVisit: r.firstVisit, lastVisit: r.lastVisit,
    visits: Number.isFinite(+r.visits) ? Math.max(1, Math.min(100000, Math.floor(+r.visits))) : 1,
    notes: str(r.notes, 4000)
  };
}
