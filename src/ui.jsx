import { monthDays } from '../scheduler.js';
export const api = async (url, body, method = body ? 'POST' : 'GET') => {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(j.error || 'Request failed'), { status: r.status });
  return j;
};
const badge = { Approved: 'bg-green-100 text-green-800', Pending: 'bg-amber-100 text-amber-800', 'Partially Approved': 'bg-sky-100 text-sky-800', Rejected: 'bg-red-100 text-red-800' };
export const Badge = ({ s }) => <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge[s]}`}>{s}</span>;
export const Card = ({ label, children }) => <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4"><p className="text-sm text-slate-500">{label}</p><div className="text-2xl font-semibold">{children}</div></div>;
export const Calendar = ({ month, onPick, tone, note }) => <div className="grid grid-cols-7 gap-1 max-w-xl">
  {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => <b key={d} className="text-xs text-center">{d}</b>)}
  {monthDays(month).map((d,i) => <button type="button" key={d} onClick={() => onPick?.(d)} style={i ? undefined : { gridColumnStart: new Date(d).getUTCDay() + 1 }}
    className={`min-h-12 !px-1 border border-slate-200 text-sm ${tone?.(d) || '!bg-white !text-slate-900'}`}>{i+1}<span className="block text-[10px] leading-tight break-words">{note?.(d)}</span></button>)}
</div>;
