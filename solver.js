import { monthDays, addDays, entitlement, preferred } from './scheduler.js';
const pick = a => a[Math.random()*a.length|0];
const shuffle = a => a.map(x => [Math.random(), x]).sort((p,q) => p[0]-q[0]).map(x => x[1]);

export function generate(db, month) {
  const days = monthDays(month), n = days.length, people = db.employees.filter(e => e.active), P = people.length;
  if (P < 3) throw Error('At least 3 available employees are needed');
  const need = db.settings.shifts, rec = 1;
  const ent = Object.fromEntries(people.map(e => [e.id, entitlement(db, month, e.id)]));
  for (const e of people) {
    const p = db.prefs[month]?.[e.id];
    if (p?.dates.filter(Boolean).length && p.status !== 'Approved') throw Error(`Approve or clear the off dates of ${e.name} first`);
    if (days.filter(d => preferred(db, d, e.id)).length > ent[e.id]) throw Error(`${e.name} has more preferred dates than total offs`);
  }
  const fixedOff = (d, id) => preferred(db, d, id), onLeave = (d, id) => people.find(e => e.id === id).leave.includes(d);
  const asked = (d, id) => db.requests?.[month]?.find(r => r.date === d && r.id === id && r.code !== 'OFF')?.code
    || (fixedOff(d, id) || onLeave(d, id) ? 'OFF' : undefined);
  const before = Array.from({length: rec}, (_,k) => { const d = addDays(days[0], -k-1); return db.rosters[d.slice(0,7)]?.[d]?.C || []; });
  const last = before[0] || [];
  const past = id => Object.entries(db.rosters).filter(([m]) => m < month).reduce((t,[,r]) => t + Object.values(r).filter(d => d.C.includes(id)).length, 0);
  // night blocks of 3 to 5 days
  const count = Math.ceil(n/5);
  const sizes = n === 5*P+1 ? [...Array(P-1).fill(5), 3, 3] : Array.from({length: count}, (_,i) => Math.floor(n/count) + (i < n % count ? 1 : 0));
  const nightPlan = () => {
    const blocks = shuffle(sizes), order = shuffle(people.map(e => e.id)).sort((a,b) => past(a)-past(b));
    const twice = order[0], queue = shuffle(order.slice(1)), owners = [];
    for (const len of blocks) owners.push(n === 5*P+1 ? (len === 3 ? twice : queue.pop()) : order[owners.length % P]);
    const night = blocks.flatMap((len,i) => Array(len).fill(owners[i]));
    const resting = (i, id) => night[i] !== id && Array.from({length: rec}, (_,k) => k+1).some(k => i-k >= 0 ? night[i-k] === id : before[k-i-1].includes(id));
    const ok = owners.every((o,i) => o !== owners[i-1]) && days.every((d,i) => !resting(i, night[i])
      && people.every(e => { const w = asked(d,e.id);
        return (w !== 'C' || night[i] === e.id) && (night[i] !== e.id || !w || w === 'C') && (!resting(i,e.id) || !w || w === 'OFF'); }));
    return ok && night;
  };
  const fill = night => {
    const grid = [], free = [];
    for (let i = 0; i < n; i++) {
      const d = days[i], row = { [night[i]]: 'C' };
      for (const { id } of people) {
        if (row[id]) continue;
        const resting = Array.from({length: rec}, (_,k) => k+1).some(k => i-k >= 0 ? night[i-k] === id : before[k-i-1].includes(id));
        if (onLeave(d,id)) row[id] = 'LEAVE';
        else if (fixedOff(d,id)) row[id] = 'OFF';
        else if (resting) row[id] = 'OFF';
        else if (asked(d,id)) row[id] = asked(d,id);
      }
      const open = shuffle(people.map(e => e.id).filter(id => !row[id]));
      free.push([...open]);
      for (const s of ['A','B']) {
        let have = Object.values(row).filter(c => c === s).length;
        if (have > need[s].need) return;
        for (; have < need[s].need; have++) { if (!open.length) return; row[open.pop()] = s; }
      }
      for (const id of open) row[id] = 'G';
      grid.push(row);
    }
    return { grid, free };
  };
  const cost = g => people.reduce((t,{id}) => {
    let off = 0, a = 0, b = 0, soft = 0, run = 0;
    g.forEach((r,i) => { const c = r[id], prev = g[i-1]?.[id];
      if (c === 'OFF') { off++; if (prev === 'OFF') soft += 1.5; }
      if (c === 'A') { a++; if (prev === 'B') soft += 3; } if (c === 'B') b++;
      run = ['A','B','C','G'].includes(c) ? run+1 : 0; if (run > 6) soft += 4; });
    return t + 50*(off-ent[id])**2 + (a - n*need.A.need/P)**2 + (b - n*need.B.need/P)**2 + soft;
  }, 0);
  let best;
  for (let attempt = 0, tried = 0; attempt < 4000 && tried < 6; attempt++) {
    const night = nightPlan(); if (!night) continue;
    const f = fill(night); if (!f) continue;
    tried++;
    const { grid, free } = f; let now = cost(grid);
    for (let k = 0, temp = 30; k < 40000; k++, temp = Math.max(.2, temp*.9998)) {
      const i = Math.random()*n|0; if (!free[i].length) continue;
      const row = grid[i], x = pick(free[i]), y = pick(free[i]), old = { ...row };
      if (x !== y) [row[x], row[y]] = [row[y], row[x]];
      else if (row[x] === 'G') row[x] = 'OFF';
      else if (row[x] === 'OFF') row[x] = 'G';
      else continue;
      const next = cost(grid);
      if (next <= now || Math.random() < Math.exp((now-next)/temp)) now = next; else grid[i] = old;
    }
    if (!best || now < best.score) best = { score: now, grid };
  }
  if (best && people.some(e => best.grid.filter(r => r[e.id] === 'OFF').length !== ent[e.id])) throw Error('The off totals cannot be met with full A, B and C cover. Lower some totals.');
  if (!best) throw Error('No roster fits these rules. Reduce requests or leave for the same days (3 people are needed every day).');
  return Object.fromEntries(days.map((d,i) => [d, Object.fromEntries(['A','B','C','G'].map(s => [s, people.filter(e => best.grid[i][e.id] === s).map(e => e.id)]))]));
}
