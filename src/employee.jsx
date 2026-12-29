import { useEffect, useState } from 'react';
import { api, Badge, Card, Calendar } from './ui.jsx';

export function Password() {
  const [msg, setMsg] = useState('');
  return <form className="flex flex-col gap-2 max-w-xs my-3" onSubmit={e => { e.preventDefault(); const f = e.target;
    api('/api/password', { current: f.current.value, password: f.password.value }).then(() => { setMsg('Password changed'); f.reset(); }).catch(x => setMsg(x.message)); }}>
    <input name="current" type="password" placeholder="Current password" required />
    <input name="password" type="password" placeholder="New password (8+)" minLength="8" required />
    <button>Change password</button><p role="status">{msg}</p></form>;
}

const tabs = ['My Dashboard','My Holidays','My Shift Schedule','My History','Change Password'];
export default function Employee({ logout }) {
  const shift = n => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth()+n); return d.toLocaleDateString('en-CA').slice(0,7); };
  const [tab, setTab] = useState(tabs[0]), [month, setMonth] = useState(shift(0)), [data, setData] = useState(), [sel, setSel] = useState([]), [msg, setMsg] = useState('');
  const load = () => api('/api/my?month=' + month).then(d => { setData(d); setSel(d.pref.dates.filter(x => x && !d.pref.reject?.[x])); }).catch(x => setMsg(x.message));
  useEffect(() => { setData(); setMsg(''); load(); }, [month]);
  const open = t => { setTab(t); setMonth(shift(t === tabs[1] ? 1 : t === tabs[3] ? -1 : 0)); };
  const submit = () => confirm(`Submit ${sel.length} preferred off date(s)? They will be locked.`) && api('/api/my/holidays', { month, dates: sel }).then(() => load()).then(() => setMsg('Request sent to the administrator.')).catch(x => setMsg(x.message));
  const count = s => data.days.filter(d => d.shifts.includes(s)).length;
  const now = new Date().toLocaleDateString('en-CA');
  return <div className="md:flex min-h-screen">
    <nav className="bg-teal-950 p-3 md:w-56 flex md:flex-col gap-1 overflow-x-auto shrink-0">
      {tabs.map(t => <button key={t} onClick={() => open(t)} className={`text-left whitespace-nowrap ${t === tab ? '!bg-teal-600' : '!bg-transparent'}`}>{t}</button>)}
      <button className="!bg-transparent text-left" onClick={logout}>Logout</button></nav>
    <main className="p-4 flex-1 min-w-0">
      <h1 className="text-2xl font-bold">{tab === tabs[0] && data ? `Welcome, ${data.name}` : tab}</h1>
      {tab !== tabs[4] && <input type="month" className="my-2" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />}
      <p role="status" className="text-sm mb-2">{msg}</p>
      {tab === tabs[4] ? <Password /> : !data ? <p>Loading…</p> : tab === tabs[1] ? <>
        <p className="mb-2">Total offs: {data.offs}. Selected: {sel.length}. Left for automatic allocation: {data.offs - sel.length} <Badge s={data.pref.status} /> {!data.canSubmit && 'Locked'}</p>
        {Object.entries(data.pref.reject || {}).map(([d,why]) => <p key={d} className="text-red-700 text-sm">{d} rejected: {why}. Pick a replacement.</p>)}
        <Calendar month={month} tone={d => sel.includes(d) ? '!bg-teal-700' : data.pref.reject?.[d] ? '!bg-red-200 !text-red-900' : ''}
          onPick={d => data.canSubmit && !data.pref.reject?.[d] && setSel(sel.includes(d) ? sel.filter(x => x !== d) : sel.length < data.offs ? [...sel, d] : sel)} />
        {data.canSubmit && <button className="mt-3 disabled:opacity-40" disabled={sel.length > data.offs} onClick={submit}>Submit request</button>}
      </> : <>
        {tab === tabs[0] && <div className="grid sm:grid-cols-3 gap-3 mb-3">
          <Card label="Holiday request"><Badge s={data.pref.status} /></Card>
          <Card label="Approved holidays">{data.pref.status === 'Approved' ? data.pref.dates.map(d => +d.slice(8)).join(', ') : 'None yet'}</Card>
          <Card label="Shifts this month">A {count('A')}, B {count('B')}, C {count('C')}</Card>
          <Card label="Next shifts"><span className="text-sm">{data.days.filter(d => d.date >= now && d.shifts.length).slice(0,3).map(d => <span className="block" key={d.date}>{d.date}: {d.shifts.join()}</span>)}</span></Card>
          <Card label="Upcoming holidays"><span className="text-sm">{data.holidays.map(h => <span className="block" key={h.date}>{h.date}: {h.name}</span>)}</span></Card>
        </div>}
        {!data.published ? <p>The roster for this month is not published yet.</p> : tab !== tabs[0] &&
          <Calendar month={month} note={d => { const x = data.days.find(y => y.date === d); return x.shifts.map(s => `${s} ${data.times[s].time}`).join() || x.off; }}
            tone={d => { const x = data.days.find(y => y.date === d); return { 'my off': '!bg-teal-200 !text-teal-950', 'auto off': '!bg-orange-200 !text-orange-950', leave: '!bg-red-200 !text-red-950' }[x.off] || '!bg-sky-50 !text-slate-900'; }} />}
      </>}
    </main></div>;
}
