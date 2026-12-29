import { monthDays, kind } from '../scheduler.js';
const color = { A: '!bg-amber-100', B: '!bg-sky-100', C: '!bg-indigo-200', G: '!bg-green-100', PREF: '!bg-teal-300', AUTO: '!bg-orange-200', LEAVE: '!bg-red-200' };
const offText = { PREF: 'OFF (chosen)', AUTO: 'OFF (auto)', LEAVE: 'Leave' };
export const codeOf = (db, date, e) => { const k = kind(db, date, e); return { PREF: 'OFF', AUTO: 'OFF', LEAVE: 'L' }[k] || k; };
export function Matrix({ db, month, change }) {
  return <div className="overflow-x-auto"><table><thead><tr><th>DAY</th><th>Date</th>{db.employees.map(e => <th key={e.id}>{e.name}</th>)}</tr></thead><tbody>
    {monthDays(month).map((d,i) => <tr key={d}><td>{new Date(d).toLocaleDateString('en',{weekday:'short',timeZone:'UTC'}).toUpperCase()}</td><td>Day {i+1}</td>
      {db.employees.map(e => { const k = kind(db, d, e);
        return <td key={e.id}><select className={color[k]} value={offText[k] ? 'OFF' : k} onChange={v => change(d, e.id, v.target.value)}>
          {['A','B','C','G','OFF'].map(o => <option key={o} value={o}>{o === 'OFF' ? offText[k] || 'OFF' : o}</option>)}</select></td>; })}</tr>)}
  </tbody></table></div>;
}
