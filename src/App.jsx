import { useEffect, useState } from 'react';
import { HolidayAdmin, Account } from './holidays.jsx';
import { api, Card, Calendar } from './ui.jsx';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { generate } from '../solver.js';
import { Allocation } from './allocation.jsx';
import { Matrix, codeOf } from './matrix.jsx';
import { SHIFTS, isOffDay, violations, summary, monthDays, isSunday, isClosed, offReason, inRecovery } from '../scheduler.js';

const tabs = ['Dashboard','Employee Holiday Management','Monthly Off-Day Allocation','Monthly Shift Roster','Odisha Holiday Calendar','Reports','Settings'];
const color = { A: 'bg-amber-100', B: 'bg-sky-100', C: 'bg-indigo-200', G: 'bg-green-100' };
const Table = ({ head, rows }) => <div className="overflow-x-auto"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map((r,i) => <tr key={i}>{r.map((c,j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;

export default function Admin({ logout, password }) {
  const [db, setDb] = useState(), [ver, setVer] = useState(), [tab, setTab] = useState(tabs[0]);
  const next = new Date(); next.setDate(1); next.setMonth(next.getMonth()+1);
  const [month, setMonth] = useState(`${next.getFullYear()}-${String(next.getMonth()+1).padStart(2,'0')}`);
  const [person, setPerson] = useState(''), [who, setWho] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = () => api('/api/state').then(r => { setDb(r.data); setVer(r.version); }).catch(e => setMsg(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (tab === tabs[0] || tab === tabs[1]) load(); }, [tab, month]);
  if (!db) return <p className="p-6">{msg || 'Loading…'}</p>;

  const save = async change => {
    const d = structuredClone(db); change(d); setBusy(true);
    try { const j = await api('/api/state', { data: d, version: ver }, 'PUT'); setDb(d); setVer(j.version); setMsg('Saved'); }
    catch (e) { setMsg('Not saved: ' + e.message); if (e.status === 409) await load(); }
    setBusy(false);
  };
  const days = monthDays(month), roster = db.rosters[month];
  const name = id => db.employees.find(e => e.id === id)?.name || '?';
  const prefs = id => db.prefs[month]?.[id] || { dates: [], status: 'Pending' };
  const remark = d => [isSunday(d) && 'Sunday', ...db.holidays.filter(h => h.date === d).map(h => `${h.name} (${h.type})`)].filter(Boolean).join(', ');
  const shortage = d => isClosed(d, db) ? [] : SHIFTS.map(s => [s, db.settings.shifts[s].need - (roster?.[d][s].length || 0)]).filter(x => x[1] > 0);
  const stats = summary(db, month);
  const nights = db.employees.map((e,i) => e.active ? stats[i].C : null).filter(x => x !== null);
  const fair = Math.max(...nights) - Math.min(...nights) <= 1;

  const make = () => {
    if (roster && !confirm('Replace the saved roster, including manual edits?')) return;
    try { const made = generate(db, month); save(d => { d.rosters[month] = made; delete (d.published ||= {})[month]; }); }
    catch (e) { setMsg(e.message); }
  };
  const change = (date, id, code) => {
    const d = structuredClone(db), day = d.rosters[month][date];
    for (const s of SHIFTS) day[s] = (day[s] || []).filter(x => x !== id);
    if (code !== 'OFF') day[code].push(id);
    const nextMonth = monthDays(month).at(-1);
    const after = new Date(Date.parse(nextMonth) + 864e5).toISOString().slice(0,7);
    const check = x => [...violations(x, month), ...violations(x, after)];
    const old = check(db), bad = check(d).filter(v => !old.includes(v));
    const onlyHoliday = bad.every(v => v.endsWith('(holiday)'));
    if (bad.length && !onlyHoliday) return alert('Not allowed:\n' + bad.join('\n'));
    if (bad.length && !confirm('Override an approved holiday?\n' + bad.join('\n'))) return;
    save(x => x.rosters[month] = d.rosters[month]);
  };

  const head = who ? ['Date','Day', ...SHIFTS.map(s => `${s} (${db.settings.shifts[s].time})`), 'Holiday / remarks'] : ['DAY','Date', ...db.employees.map(e => e.name)];
  const exportRows = () => days.map(d => {
    const day = new Date(d).toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' });
    if (who) { const e = db.employees.find(x => x.id === who);
      return [d, day, ...SHIFTS.map(s => roster[d][s].includes(who) ? 'Duty' : ''), offReason(db,d,e) || (inRecovery(db,d,who) ? 'Recovery' : remark(d))]; }
    return [day.toUpperCase(), `Day ${+d.slice(8)}`, ...db.employees.map(e => codeOf(db, d, e))];
  });
  const excel = () => { const b = XLSX.utils.book_new();
    const rows = exportRows(), title = [month, SHIFTS.map(k => `${k}: ${db.settings.shifts[k].time}`).join(', ')];
    const totals = ['', 'TOTAL', ...db.employees.map((e,i) => ['A','B','C','G','OFF','L'].map(k => `${k}-${rows.filter(r => r[i+2] === k).length}`).join(', '))];
    XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet([title, [], head, ...rows, ...(who ? [] : [[], totals])]), 'Roster');
    XLSX.utils.book_append_sheet(b, XLSX.utils.json_to_sheet(stats), 'Summary');
    XLSX.writeFile(b, `roster-${month}-${who ? name(who) : 'all'}.xlsx`); };
  const pdf = () => { const p = new jsPDF({ orientation: 'landscape' }); p.text(`Duty roster ${month} ${who ? name(who) : ''}`, 14, 12);
    autoTable(p, { head: [head], body: exportRows(), startY: 16, styles: { fontSize: 7 } }); p.save(`roster-${month}.pdf`); };
  const report = <Table head={['Employee','Total offs','Preferred','Automatic','Remaining','A','B','C (nights)','General','Working days','Leave']}
    rows={stats.map(s => [s.name,s.offs,s.preferred,s.automatic,s.remaining,s.A,s.B,s.C,s.G,s.worked,s.leave])} />;
  const upcoming = db.holidays.filter(h => h.date >= new Date().toLocaleDateString('en-CA')).sort((a,b) => a.date.localeCompare(b.date));

  const addHolidays = e => { e.preventDefault(); const f = new FormData(e.target);
    const lines = f.get('list').trim().split('\n').map(l => l.split(',').map(x => x.trim()));
    if (lines.some(([d,n]) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d)) || !n)) return setMsg('Each line must be: 2027-01-26, Republic Day');
    save(x => lines.forEach(([date, ...n]) => x.holidays = [...x.holidays.filter(h => h.date !== date), { date, name: n.join(', '), type: f.get('type'), staff: true }]));
    e.target.reset(); };

  return <div className="md:flex min-h-screen">
    <nav className="bg-teal-950 p-3 md:w-56 flex md:flex-col gap-1 overflow-x-auto shrink-0">
      {tabs.map(t => <button key={t} onClick={() => setTab(t)} className={`text-left whitespace-nowrap ${t === tab ? 'bg-teal-600' : 'bg-transparent'}`}>{t}</button>)}
      <button className="bg-transparent text-left" onClick={logout}>Logout</button>
    </nav>
    <main className={`p-4 flex-1 min-w-0 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
      <div className="flex flex-wrap gap-3 items-center mb-3"><h1 className="text-2xl font-bold">{tab}</h1>
        <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} /><span role="status" className="text-sm">{msg}</span></div>
      {roster && violations(db, month).length > 0 && <p className="bg-red-100 p-2 mb-2">Rule conflicts: {violations(db, month).join('; ')}</p>}
      {roster && days.some(d => shortage(d).length) && <p className="bg-red-100 p-2 mb-2">
        Staffing shortage: {days.reduce((t,d) => t + shortage(d).reduce((a,x) => a+x[1], 0), 0)} shift places are unfilled. Hire more staff, lower the required numbers in Settings, or move holidays.</p>}

      {tab === 'Dashboard' && <>
        <div className="grid sm:grid-cols-3 gap-3">{[['Total employees', db.employees.length],
          ['Holiday requests pending', db.employees.filter(e => prefs(e.id).dates.length && prefs(e.id).status !== 'Approved').length],
          ['Approved requests', db.employees.filter(e => prefs(e.id).status === 'Approved').length],
          ['Month', month], ['Roster', !roster ? 'Not generated' : db.published?.[month] ? 'Published' : 'Draft'],
          ['Night shifts', stats.reduce((t,s) => t+s.C, 0)]].map(([l,v]) => <Card key={l} label={l}>{v}</Card>)}</div>
        <h2>Duty summary and night distribution</h2>{report}
        <h2>Upcoming holidays</h2>{upcoming.slice(0,5).map(h => <p key={h.date}>{h.date}: {h.name}</p>)}{!upcoming.length && <p>Add them in Holiday Calendar.</p>}
      </>}

      {tab === tabs[1] && <>
        <HolidayAdmin db={db} month={month} save={save} />
        <h2>Conflicts with staffing</h2>
        {days.filter(d => !isClosed(d,db)).map(d => { const free = db.employees.filter(e => e.active && !e.leave.includes(d) && !prefs(e.id).dates.includes(d)).length;
          const need = SHIFTS.reduce((t,s) => t + db.settings.shifts[s].need, 0);
          return free < need && <p key={d} className="text-sm text-red-700">{d}: {need} places, at most {free} people free</p>; })}
      </>}

      {tab === tabs[1] && <>
        <h2>Team and logins</h2>
        <Table head={['Name','Available','Leave dates','Add leave','Login','']} rows={db.employees.map((e,i) => [
          <input key={e.id+e.name} defaultValue={e.name} onBlur={v => v.target.value.trim() && v.target.value !== e.name && save(d => d.employees[i].name = v.target.value.trim())} />,
          <input type="checkbox" checked={e.active} onChange={v => save(d => d.employees[i].active = v.target.checked)} />,
          e.leave.map(l => <button key={l} className="m-0.5 text-xs" onClick={() => save(d => d.employees[i].leave = d.employees[i].leave.filter(x => x !== l))}>{l} ✕</button>),
          <input type="date" value="" onChange={v => v.target.value && save(d => d.employees[i].leave = [...new Set([...e.leave, v.target.value])])} />,
          <Account key={e.id} id={e.id} />,
          <button onClick={() => confirm(`Remove ${e.name}?`) && (Object.values(db.rosters).some(r => Object.values(r).some(x => SHIFTS.some(s => x[s].includes(e.id))))
            ? setMsg('This person is in saved rosters. Untick Available instead.') : save(d => d.employees.splice(i,1)))}>Remove</button>])} />
        <button className="mt-3" onClick={() => save(d => d.employees.push({ id: 'e'+Date.now(), name: 'New employee', active: true, leave: [] }))}>Add employee</button>
      </>}

      {tab === tabs[2] && <Allocation db={db} month={month} save={save} make={make} change={change} />}

      {tab === tabs[3] && <>
        <div className="flex flex-wrap gap-2 mb-2 noprint"><button onClick={make}>Generate monthly roster</button>
          <select value={who} onChange={e => setWho(e.target.value)}><option value="">All employees</option>{db.employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
          {roster && <><button onClick={() => confirm(db.published?.[month] ? 'Hide this roster from employees?' : 'Publish this roster to employees?') && save(d => (d.published ||= {})[month] = !d.published[month])}>{db.published?.[month] ? 'Unpublish' : 'Publish'}</button><button onClick={excel}>Excel</button><button onClick={pdf}>PDF</button><button onClick={() => print()}>Print</button>
            <button onClick={() => confirm('Delete this roster?') && save(d => { delete d.rosters[month]; delete d.published?.[month]; })}>Delete</button></>}</div>
        <p className="text-sm noprint mb-2">Saved months: {Object.keys(db.rosters).sort().map(m => <button key={m} className="mr-1" onClick={() => setMonth(m)}>{m}</button>)}</p>
        <details className="mb-2 noprint"><summary>Shift and off requests for {month}</summary>
          <p className="text-sm">One per line: name, day number, A / B / C / G / OFF. Generate again after saving.</p>
          <textarea key={month} rows="4" className="border w-full max-w-md bg-white p-2" defaultValue={(db.requests?.[month] || []).map(r => `${name(r.id)}, ${+r.date.slice(8)}, ${r.code}`).join('\n')}
            onBlur={v => { const lines = v.target.value.split('\n').filter(l => l.trim()).map(l => { const [who, day, code] = l.split(',').map(x => x.trim());
                return { id: db.employees.find(e => e.name.trim().toLowerCase() === who?.toLowerCase())?.id, date: days[+day - 1], code: code?.toUpperCase() }; });
              if (lines.some(r => !r.id || !r.date || !['A','B','C','G','OFF'].includes(r.code))) return setMsg('Check the request lines: name, day, shift');
              save(d => (d.requests ||= {})[month] = lines); }} /></details>
        {roster && (who ? <Table head={head} rows={exportRows()} /> : <Matrix db={db} month={month} change={change} />)}
      </>}

      {tab === tabs[4] && <>
        <p className="mb-2">Choose who the holiday is for, then click a date to add it. Click it again to remove it.</p>
        <select className="mb-2" value={person} onChange={e => setPerson(e.target.value)}><option value="">Everyone (public holiday)</option>
          {db.employees.map(e => <option key={e.id} value={e.id}>{e.name} (own leave)</option>)}</select>
        <Calendar month={month}
          note={d => db.holidays.find(h => h.date === d)?.name || db.employees.filter(e => e.leave.includes(d)).map(e => e.name.split(' ')[0]).join(', ')}
          tone={d => (person ? db.employees.find(e => e.id === person)?.leave.includes(d) : db.holidays.some(h => h.date === d)) ? '!bg-green-200 !text-green-900' : isOffDay(d,db) ? '!bg-rose-100 !text-rose-900' : ''}
          onPick={d => {
            if (person) return save(x => { const e = x.employees.find(y => y.id === person); e.leave = e.leave.includes(d) ? e.leave.filter(y => y !== d) : [...e.leave, d]; });
            if (db.holidays.some(h => h.date === d)) return confirm(`Remove the holiday on ${d}?`) && save(x => x.holidays = x.holidays.filter(h => h.date !== d));
            const title = prompt(`Holiday name for ${d}`)?.trim();
            if (title) save(x => x.holidays.push({ date: d, name: title, type: 'Manual', staff: true }));
          }} />
        <form onSubmit={addHolidays} className="flex flex-wrap gap-2 items-start mb-3">
          <textarea name="list" required rows="4" className="border rounded p-2 w-full max-w-md bg-white" placeholder={'One per line, from the official Odisha list:\n2027-01-26, Republic Day'} />
          <select name="type"><option>Odisha government</option><option>Manual</option></select><button>Add holidays</button></form>
        <Table head={['Date','Name','Type','Staff needed?','Optional','']} rows={db.holidays.filter(h => h.date.startsWith(month.slice(0,4))).sort((a,b) => a.date.localeCompare(b.date)).map(h => [
          <input key={h.date} type="date" defaultValue={h.date} onBlur={v => { const x = v.target.value; if (x && x !== h.date && !db.holidays.some(y => y.date === x)) save(d => d.holidays.find(y => y.date === h.date).date = x); }} />,
          <input key={h.name} defaultValue={h.name} onBlur={v => v.target.value.trim() && v.target.value !== h.name && save(d => d.holidays.find(y => y.date === h.date).name = v.target.value.trim())} />, h.type,
          <input type="checkbox" checked={h.staff} onChange={v => save(d => d.holidays.find(x => x.date === h.date).staff = v.target.checked)} />,
          <input type="checkbox" checked={!!h.optional} onChange={v => save(d => { const x = d.holidays.find(y => y.date === h.date); x.optional = v.target.checked; if (x.optional) x.staff = true; })} />,
          <button onClick={() => confirm('Delete this holiday?') && save(d => d.holidays = d.holidays.filter(x => x.date !== h.date))}>Remove</button>])} />
      </>}

      {tab === 'Reports' && <>{report}
        <h2>Night shifts per employee</h2>{stats.map((x,i) => <div key={i} className="flex gap-2 items-center mb-1 text-sm"><span className="w-28 truncate">{x.name}</span>
          <div className="bg-indigo-500 h-4 rounded" style={{ width: `${x.C / Math.max(1, ...stats.map(y => y.C)) * 60}%` }} />{x.C}</div>)}<p className="mt-2">{!roster ? 'Generate a roster to check fairness.' : fair ? 'Night shifts are fairly shared (difference of 1 at most).' : 'Night shifts are uneven this month.'}</p></>}

      {tab === 'Settings' && <>
        <Table head={['Shift','Timing','Staff required']} rows={SHIFTS.map(s => [s,
          <input defaultValue={db.settings.shifts[s].time} onBlur={v => v.target.value !== db.settings.shifts[s].time && save(d => d.settings.shifts[s].time = v.target.value)} />,
          <input type="number" min="0" value={db.settings.shifts[s].need} onChange={v => save(d => d.settings.shifts[s].need = Math.max(0, Math.floor(+v.target.value)))} />])} />
        <label className="block mt-3"><input type="checkbox" checked={db.settings.staffSundays} onChange={v => save(d => d.settings.staffSundays = v.target.checked)} /> Staff shifts on Sundays</label>
        <label className="block mt-3">Last day to submit next month’s holidays <input type="number" min="1" max="31" value={db.settings.deadlineDay || 31} onChange={v => save(d => d.settings.deadlineDay = Math.min(31, Math.max(1, +v.target.value || 31)))} /></label>
        <h2>Change admin password</h2>{password}
      </>}
    </main>
  </div>;
}
