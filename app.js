import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { SHIFTS, monthDays, offReason, inRecovery, violations, entitlement, kind } from './scheduler.js';

export function createApp(store, users, { secret, setupKey }) {
  const app = express(); app.use(express.json({ limit: '5mb' }));
  const fail = (res, code, error) => res.status(code).json({ error });
  const wrap = f => (req, res, next) => f(req, res, next).catch(next);
  const okUser = (u, p) => typeof u === 'string' && /^[\w.@-]{3,60}$/.test(u) && typeof p === 'string' && p.length >= 8 && p.length <= 72;
  const hash = p => bcrypt.hash(p, 12);
  const cookie = (res, v, age) => res.cookie('token', v, { httpOnly: true, sameSite: 'strict', secure: process.env.SECURE_COOKIE === 'true', maxAge: age });
  const sign = (res, u) => cookie(res, jwt.sign({ id: u.id, v: u.v }, secret, { expiresIn: '8h' }), 8*36e5);
  const tries = new Map();
  const auth = role => wrap(async (req, res, next) => {
    let t; try { t = jwt.verify(req.headers.cookie?.match(/(?:^|; )token=([^;]+)/)?.[1], secret); } catch { return fail(res, 401, 'Please log in'); }
    const u = await users.byId(t.id);
    if (!u || !u.active || u.v !== t.v) return fail(res, 401, 'Please log in');
    if (role && u.role !== role) return fail(res, 403, 'Not allowed');
    req.user = u; next();
  });

  app.get('/api/me', wrap(async (req, res, next) => (await users.hasAdmin()) ? next() : res.json({ needsSetup: true })), auth(),
    (req, res) => res.json({ role: req.user.role, username: req.user.username }));
  app.post('/api/setup', wrap(async (req, res) => {
    const { username, password, key } = req.body;
    if (await users.hasAdmin()) return fail(res, 403, 'Admin already exists');
    if (!setupKey || String(key).trim() !== setupKey) return fail(res, 403, 'Wrong setup key. Enter the text after SETUP_KEY= in .env, and restart the app after editing it.');
    if (!okUser(username, password)) return fail(res, 400, 'Username 3+ characters, password 8 to 72');
    // fixed id: the database refuses a second admin
    await users.create({ id: 'admin', username: username.toLowerCase(), hash: await hash(password), role: 'admin', active: true, v: 1 });
    res.json({ ok: true });
  }));
  app.post('/api/login', wrap(async (req, res) => {
    const { username, password, role } = req.body, k = req.ip + String(username).toLowerCase(), now = Date.now();
    const a = tries.get(k)?.until > now ? tries.get(k) : { n: 0, until: now + 9e5 };
    if (a.n >= 8) return fail(res, 429, 'Too many attempts. Wait 15 minutes.');
    const u = await users.byName(String(username).toLowerCase());
    if (!u || u.role !== role || !u.active || !await bcrypt.compare(String(password), u.hash)) { a.n++; tries.set(k, a); return fail(res, 401, 'Wrong username or password'); }
    tries.delete(k); sign(res, u); res.json({ role: u.role, username: u.username });
  }));
  app.post('/api/logout', (req, res) => { cookie(res, '', 0); res.json({ ok: true }); });
  app.post('/api/password', auth(), wrap(async (req, res) => {
    const { current, password } = req.body, u = req.user;
    if (!await bcrypt.compare(String(current), u.hash)) return fail(res, 400, 'Current password is wrong');
    if (!okUser(u.username, password)) return fail(res, 400, 'New password must be 8 to 72 characters');
    const n = { ...u, hash: await hash(password), v: u.v + 1 }; await users.update(u.id, { hash: n.hash, v: n.v }); sign(res, n); res.json({ ok: true });
  }));

  app.get('/api/users', auth('admin'), wrap(async (req, res) =>
    res.json((await users.list()).map(({ id, username, role, active }) => ({ id, username, role, active })))));
  // create an employee login, reset its password, or switch it on and off
  app.post('/api/users', auth('admin'), wrap(async (req, res) => {
    const { employeeId, username, password, active } = req.body, { data } = await store.get();
    if (!data.employees.some(e => e.id === employeeId) || employeeId === 'admin') return fail(res, 400, 'Unknown employee');
    const old = await users.byId(employeeId);
    if (old && typeof active === 'boolean') await users.update(employeeId, { active, v: old.v + 1 });
    else {
      const name = old?.username || String(username).toLowerCase();
      if (!okUser(name, password)) return fail(res, 400, 'Username 3+ characters (no spaces), password 8 to 72');
      if (old) await users.update(employeeId, { hash: await hash(password), v: old.v + 1 });
      else if (await users.byName(name)) return fail(res, 400, 'Username is taken');
      else await users.create({ id: employeeId, username: name, hash: await hash(password), role: 'employee', active: true, v: 1 });
    }
    res.json({ ok: true });
  }));

  app.get('/api/state', auth('admin'), wrap(async (req, res) => res.json(await store.get())));
  app.put('/api/state', auth('admin'), wrap(async (req, res) => {
    const { data, version } = req.body;
    if (!Array.isArray(data?.employees) || !data.employees.every(e => typeof e.id === 'string' && e.name?.trim?.() && Array.isArray(e.leave))
      || !SHIFTS.every(s => Number.isInteger(data.settings?.shifts?.[s]?.need) && data.settings.shifts[s].need >= 0)
      || !Object.values(data.offs || {}).every(m => Object.values(m).every(v => Number.isInteger(v) && v >= 0 && v <= 31))
      || !Array.isArray(data.holidays) || !data.prefs || !data.rosters) return fail(res, 400, 'Invalid data');
    const old = (await store.get()).data;
    for (const m of Object.keys(data.rosters)) {
      if (JSON.stringify(data.rosters[m]) === JSON.stringify(old.rosters[m])) continue;
      const before = violations(old, m), bad = violations(data, m).filter(v => !before.includes(v) && !v.endsWith('(holiday)'));
      if (bad.length) return fail(res, 400, bad[0]);
    }
    (await store.put(data, version)) ? res.json({ version: version + 1 }) : fail(res, 409, 'Data changed elsewhere and was reloaded. Please repeat your last change.');
  }));

  // employee routes: identity comes only from the login, never from the request
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: process.env.APP_TZ || 'Asia/Kolkata' });
  const canSubmit = (data, month, p) => {
    const t = today(); if (month <= t.slice(0,7)) return false;
    if (p?.unlocked || Object.keys(p?.reject || {}).length) return true;
    if (p?.dates?.filter(Boolean).length) return false;
    const n = new Date(t.slice(0,7) + '-01'); n.setUTCMonth(n.getUTCMonth() + 1);
    return month !== n.toISOString().slice(0,7) || +t.slice(8) <= (data.settings.deadlineDay || 31);
  };
  const validMonth = m => /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
  app.get('/api/my', auth('employee'), wrap(async (req, res) => {
    const { data } = await store.get(), month = String(req.query.month), e = data.employees.find(x => x.id === req.user.id);
    if (!e || !validMonth(month)) return fail(res, 400, 'Invalid request');
    const p = data.prefs[month]?.[e.id], published = !!data.published?.[month];
    res.json({ name: e.name, pref: p || { dates: [], status: 'Pending' }, canSubmit: canSubmit(data, month, p), published,
      times: data.settings.shifts, holidays: data.holidays.filter(h => h.date >= today()).sort((a,b) => a.date.localeCompare(b.date)).slice(0,5),
      offs: entitlement(data, month, e.id),
      days: published ? monthDays(month).map(date => { const k = kind(data, date, e);
        return { date, shifts: SHIFTS.includes(k) ? [k] : [], off: { LEAVE: 'leave', PREF: 'my off', AUTO: 'auto off' }[k] || '' }; }) : [] });
  }));
  app.post('/api/my/holidays', auth('employee'), wrap(async (req, res) => {
    const { month, dates } = req.body;
    for (let i = 0; i < 3; i++) {
      const { data, version } = await store.get();
      if (!validMonth(month) || !data.employees.some(e => e.id === req.user.id)) return fail(res, 400, 'Invalid request');
      const p = data.prefs[month]?.[req.user.id];
      if (!canSubmit(data, month, p)) return fail(res, 403, 'Submissions are locked for this month');
      if (!Array.isArray(dates) || dates.length > entitlement(data, month, req.user.id) || new Set(dates).size !== dates.length || !dates.every(d => monthDays(month).includes(d)))
        return fail(res, 400, 'Choose different dates in this month, no more than your total off days');
      const rejected = Object.keys(p?.reject || {});
      if (rejected.length && !p.unlocked && (dates.some(d => rejected.includes(d)) || p.dates.some(d => !rejected.includes(d) && !dates.includes(d))))
        return fail(res, 400, 'Replace only the rejected dates');
      (data.prefs[month] ||= {})[req.user.id] = { dates: [...dates].sort(), status: 'Pending' };
      if (await store.put(data, version)) return res.json({ ok: true });
    }
    fail(res, 409, 'Busy. Try again.');
  }));

  app.use(express.static('dist'));
  app.use((err, req, res, next) => { console.error(err.message); fail(res, err.status || 500, 'Something went wrong'); });
  return app;
}
