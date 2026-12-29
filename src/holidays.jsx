import { useEffect, useState } from 'react';
import { monthDays, isSunday, offReason, entitlement } from '../scheduler.js';
import { api, Badge, Calendar } from './ui.jsx';

export function HolidayAdmin({ db, month, save }) {
  const [id, setId] = useState();
  const get = i => db.prefs[month]?.[i] || { dates: [], status: 'Pending' };
  const set = (i, p) => save(d => (d.prefs[month] ||= {})[i] = p);
  const e = db.employees.find(x => x.id === id), p = e && get(id), chosen = p?.dates.filter(Boolean) || [];
  const reject = d => {
    const why = prompt(`Reason for rejecting ${d}. The employee will be asked for a replacement.`);
    if (!why?.trim()) return;
    const r = { ...p.reject, [d]: why.trim() };
    set(id, { dates: chosen, reject: r, status: Object.keys(r).length === chosen.length ? 'Rejected' : 'Partially Approved' });
  };
  return <>
    <div className="overflow-x-auto"><table><thead><tr>{['Employee','Selected days','Total','Status','Action'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
      {db.employees.map(x => { const q = get(x.id), c = q.dates.filter(Boolean);
        return <tr key={x.id}><td>{x.name}</td><td>{c.map(d => +d.slice(8)).join(', ') || 'Not submitted'}</td><td>{c.length}</td><td><Badge s={q.status} /></td>
          <td><button onClick={() => setId(x.id)}>{q.status === 'Approved' ? 'View' : 'Review'}</button></td></tr>; })}
    </tbody></table></div>
    {e && <div className="fixed inset-0 bg-black/40 grid place-items-center p-3 z-10"><div className="bg-white rounded-xl p-4 w-full max-w-xl max-h-full overflow-auto">
      <h2>{e.name}: {month} ({chosen.length} days)</h2><Badge s={p.status} />
      <p className="text-sm my-2">Click a date to add or remove it on the employee’s behalf.</p>
      <Calendar month={month} tone={d => chosen.includes(d) ? (p.reject?.[d] ? '!bg-red-200 !text-red-900' : '!bg-teal-700') : isSunday(d) ? '!bg-rose-50 !text-rose-800' : ''}
        onPick={d => {           set(id, { dates: chosen.includes(d) ? chosen.filter(x => x !== d) : [...chosen, d].sort(), status: 'Pending' }); }} />
      <ul className="my-2 text-sm">{chosen.map(d => <li key={d} className="flex justify-between border-b py-1"><span>{d} {p.reject?.[d] && `rejected: ${p.reject[d]}`}</span>
        {!p.reject?.[d] && <button className="!bg-red-700 !py-0" onClick={() => reject(d)}>Reject</button>}</li>)}</ul>
      <div className="flex flex-wrap gap-2">
        <button disabled={!chosen.length} className="disabled:opacity-40" onClick={() => {
          const short = chosen.filter(d => db.employees.filter(x => x.id !== id && x.active && !offReason(db, d, x)).length < 3);
          if (chosen.length > entitlement(db, month, id)) return alert('More dates than the total off days');
          if (short.length) return alert('Fewer than 3 people would be available on: ' + short.join(', '));
          set(id, { dates: chosen, status: 'Approved' }); }}>Approve dates</button>
        <button onClick={() => set(id, { ...p, unlocked: true, status: 'Pending' })}>Allow employee to edit</button>
        <button className="!bg-slate-600" onClick={() => setId()}>Close</button></div>
    </div></div>}
  </>;
}

export function Account({ id }) {
  const [list, setList] = useState([]), [err, setErr] = useState('');
  const load = () => api('/api/users').then(setList).catch(x => setErr(x.message));
  useEffect(() => { load(); }, []);
  const u = list.find(x => x.id === id);
  const send = body => api('/api/users', { employeeId: id, ...body }).then(() => { setErr('Saved'); load(); }).catch(x => setErr(x.message));
  return <form className="flex flex-wrap gap-1" onSubmit={ev => { ev.preventDefault(); const f = ev.target; send({ username: u?.username || f.username.value, password: f.password.value }); f.reset(); }}>
    {u ? <b className="self-center">{u.username}{!u.active && ' (off)'}</b> : <input name="username" placeholder="Username" required className="w-28" />}
    <input name="password" type="password" placeholder={u ? 'New password' : 'Password (8+)'} minLength="8" required className="w-32" autoComplete="new-password" />
    <button>{u ? 'Reset' : 'Create login'}</button>
    {u && <button type="button" onClick={() => confirm(`${u.active ? 'Deactivate' : 'Activate'} this login?`) && send({ active: !u.active })}>{u.active ? 'Deactivate' : 'Activate'}</button>}
    <span className="text-xs">{err}</span></form>;
}
