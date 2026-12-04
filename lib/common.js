const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export function sanitize(r) {
  if (!r || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id)) return null;
  const updatedAt = Number.isFinite(+r.updatedAt) ? Math.max(0, Math.floor(+r.updatedAt)) : 0;
  if (r.deleted) return { id: r.id, deleted: true, updatedAt };
  return {
    id: r.id, updatedAt,
    date: str(r.date, 10), company: str(r.company, 100), contact: str(r.contact, 100),
    industry: str(r.industry, 100), type: str(r.type, 50), stage: str(r.stage, 50),
    amount: Number.isFinite(+r.amount) ? +r.amount : 0,
    nextDate: str(r.nextDate, 10), owner: str(r.owner, 100), notes: str(r.notes, 4000)
  };
}
