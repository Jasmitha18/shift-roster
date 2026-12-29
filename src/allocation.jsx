import { monthDays, entitlement, summary } from '../scheduler.js';
import { Matrix } from './matrix.jsx';
export function Allocation({ db, month, make, change }) {
  const rows = summary(db, month), days = monthDays(month);
  const short = days.map(d => [d, db.employees.filter(e => e.active && !e.leave.includes(d) && !(db.prefs[month]?.[e.id]?.dates || []).includes(d)).length]).filter(x => x[1] < 3);
  return <>
    <div className="overflow-x-auto"><table><thead><tr>{['Employee','Total offs','Preferred offs','System allocates','Automatic offs','Remaining','Request'].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{db.employees.map((e,i) => { const r = rows[i], p = db.prefs[month]?.[e.id];
        return <tr key={e.id}><td>{e.name}</td>
          <td>{r.offs}</td>
          <td>{r.preferred}</td><td>{r.offs - r.preferred}</td><td>{r.automatic}</td><td>{r.remaining}</td><td>{p?.dates.filter(Boolean).length ? p.status : 'No dates'}</td></tr>; })}</tbody></table></div>
    {short.map(([d,n]) => <p key={d} className="text-red-700 text-sm">{d}: only {n} people available, 3 needed. Change a requested date or leave.</p>)}
    <button className="my-3" onClick={make}>Allocate off days and generate roster</button>
    {db.rosters[month] && <><p className="text-sm mb-2">Teal: chosen off. Orange: automatic off. Red: leave. Other colours: shifts. Publish from Monthly Shift Roster.</p>
      <Matrix db={db} month={month} change={change} /></>}
  </>;
}
