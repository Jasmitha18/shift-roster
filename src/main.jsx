import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './ui.jsx';
import Admin from './App.jsx';
import Employee, { Password } from './employee.jsx';
import './index.css';

function Root() {
  const [me, setMe] = useState(), [role, setRole] = useState('admin'), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const load = () => api('/api/me').then(setMe).catch(x => { setMe(null); if (x.status !== 401) setErr('Cannot reach the server.'); });
  useEffect(() => { load(); }, []);
  const logout = () => api('/api/logout', {}).then(() => setMe(null)).catch(x => alert(x.message));
  if (me === undefined) return <p className="p-6">Loading…</p>;
  if (me?.role === 'admin') return <Admin logout={logout} password={<Password />} />;
  if (me?.role === 'employee') return <Employee logout={logout} />;
  const setup = me?.needsSetup;
  const submit = async e => { e.preventDefault(); setBusy(true); setErr('');
    const body = Object.fromEntries(new FormData(e.target));
    try { if (setup) await api('/api/setup', body);
      await api('/api/login', { username: body.username, password: body.password, role: setup ? 'admin' : role }); await load(); } catch (x) { setErr(x.message); }
    setBusy(false); };
  return <div className="min-h-screen grid place-items-center bg-teal-950 p-4">
    <form onSubmit={submit} key={String(setup)} className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm flex flex-col gap-3">
      <h1 className="text-2xl font-bold">{setup ? 'Create the admin account' : 'Shift Roster'}</h1>
      {!setup && <div className="grid grid-cols-2 gap-2">{['admin','employee'].map(r => <button type="button" key={r} onClick={() => setRole(r)}
        className={r === role ? '' : '!bg-slate-200 !text-slate-800'}>{r === 'admin' ? 'Admin login' : 'Employee login'}</button>)}</div>}
      <input name="username" placeholder="Username or email" required autoComplete="username" />
      <input name="password" type="password" placeholder="Password" required minLength={setup ? 8 : 1} />
      {setup && <input name="key" type="password" placeholder="Setup key from the .env file" required />}
      {err && <p role="alert" className="text-red-700 text-sm">{err}</p>}
      <button disabled={busy}>{busy ? 'Please wait…' : setup ? 'Create account' : 'Log in'}</button>
    </form></div>;
}
createRoot(document.getElementById('root')).render(<Root />);
