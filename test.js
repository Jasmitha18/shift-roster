import assert from 'node:assert';
import { defaults, violations, monthDays, summary, kind } from './scheduler.js';
import { generate } from './solver.js';
const db = structuredClone(defaults), month = '2027-01', picks = [5,9,4,7,0,3];
db.holidays = [{ date: '2027-01-14', name: 'Holiday' }, { date: '2027-01-26', name: 'Republic Day' }];
db.prefs[month] = Object.fromEntries(db.employees.map((e,i) => [e.id, { status: 'Approved',
  dates: Array.from({length: picks[i]}, (_,k) => monthDays(month)[(i*5 + k*3) % 31]) }]));
for (let run = 0; run < 3; run++) {
  db.rosters[month] = generate(db, month);
  assert.deepStrictEqual(violations(db, month), []);
  for (const d of monthDays(month)) for (const s of 'ABC') assert.equal(db.rosters[month][d][s].length, 1);
  for (const e of db.employees) for (const d of db.prefs[month][e.id].dates) assert.equal(kind(db, d, e), 'PREF');
  for (const s of summary(db, month)) assert.deepStrictEqual([s.preferred + s.automatic, s.remaining], [9, 0]);
}
console.table(summary(db, month));
