export const SHIFTS = ['A', 'B', 'C', 'G'];
export const defaults = {
  employees: [1,2,3,4,5,6].map(i => ({ id: 'e'+i, name: 'Employee '+i, active: true, leave: [] })),
  published: {}, settings: { staffSundays: false, shifts: {
    A: { time: '06:00-14:00', need: 1 }, B: { time: '14:00-22:00', need: 1 }, C: { time: '22:00-06:00', need: 1 }, G: { time: '10:00-17:00', need: 0 } } },
  holidays: [], prefs: {}, rosters: {}
};
export const addDays = (d, n) => new Date(Date.parse(d) + n*864e5).toISOString().slice(0,10);
export const monthDays = m => { const [y, mo] = m.split('-').map(Number);
  return Array.from({length: new Date(Date.UTC(y, mo, 0)).getUTCDate()}, (_, i) => `${m}-${String(i+1).padStart(2,'0')}`); };
export const isSunday = d => new Date(d).getUTCDay() === 0;
export const isClosed = () => false; // every day is staffed
export const isOffDay = (d, db) => { const x = new Date(d), week = Math.ceil(x.getUTCDate()/7);
  return isSunday(d) || (x.getUTCDay() === 6 && (week === 2 || week === 4)) || db.holidays.some(h => h.date === d && !h.optional); };
const pref = (db, month, id) => db.prefs[month]?.[id];
export const offReason = (db, date, e) => {
  const p = pref(db, date.slice(0,7), e.id);
  if (p?.status === 'Approved' && p.dates.includes(date)) return 'holiday';
  if (e.leave.includes(date)) return 'leave';
  if (!e.active) return 'unavailable';
};
const worked = (db, date, shift) => db.rosters[date.slice(0,7)]?.[date]?.[shift] || [];
export const inRecovery = (db, date, id) => !worked(db, date, 'C').includes(id)
  && Array.from({ length: 1 }, (_, i) => i+1).some(n => worked(db, addDays(date,-n), 'C').includes(id));
// total monthly offs come from the calendar: Sundays, 2nd and 4th Saturdays and public holidays
export const entitlement = (db, month) => monthDays(month).filter(d => isOffDay(d, db)).length;
export const preferred = (db, date, id) => offReason(db, date, { id, leave: [], active: true }) === 'holiday'
  || !!db.requests?.[date.slice(0,7)]?.some(r => r.id === id && r.date === date && r.code === 'OFF');
// what one person is doing on one day
export const kind = (db, date, e) => SHIFTS.find(s => worked(db, date, s).includes(e.id))
  || (e.leave.includes(date) ? 'LEAVE' : preferred(db, date, e.id) ? 'PREF' : 'AUTO');

// Every rule a roster must obey; used after generation and on manual edits
export function violations(db, month) {
  const out = [];
  for (const date of monthDays(month)) {
    const all = SHIFTS.flatMap(s => worked(db, date, s));
    for (const id of new Set(all)) {
      const e = db.employees.find(x => x.id === id);
      if (!e) continue;
      const say = t => out.push(`${date}: ${e.name} ${t}`);
      if (all.filter(x => x === id).length > 1) say('has two shifts');
      if (offReason(db, date, e)) say('is off (' + offReason(db, date, e) + ')');
      if (inRecovery(db, date, id)) say('needs an off after night duty');
    }
  }
  return out;
}

export function summary(db, month) {
  const days = db.rosters[month] ? monthDays(month) : [];
  return db.employees.map(e => {
    const k = days.map(d => kind(db, d, e)), n = c => k.filter(x => x === c).length;
    const total = entitlement(db, month, e.id), pref = monthDays(month).filter(d => preferred(db, d, e.id)).length, auto = n('AUTO');
    return { name: e.name, offs: total, preferred: pref, automatic: auto, remaining: total - pref - auto,
      A: n('A'), B: n('B'), C: n('C'), G: n('G'), worked: n('A')+n('B')+n('C')+n('G'), leave: n('LEAVE') };
  });
}
