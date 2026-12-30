import './config.js';
import mongoose from 'mongoose';
import { defaults } from './scheduler.js';
import { createApp } from './app.js';
const {
  MONGO_URL = 'mongodb://127.0.0.1:27017/roster',
  JWT_SECRET,
  SETUP_KEY,
  HOST = '0.0.0.0',
  PORT = 4000
} = process.env;
if (!JWT_SECRET || JWT_SECRET.length < 32 || /\s/.test(JWT_SECRET)) throw Error('JWT_SECRET in .env must be a random code of 32+ characters (the printed result, not the command)');
if (!SETUP_KEY) console.warn('SETUP_KEY is empty in .env: the admin account cannot be created');
await mongoose.connect(MONGO_URL);
const State = mongoose.model('State', new mongoose.Schema({ _id: String, data: mongoose.Schema.Types.Mixed, version: Number }, { minimize: false }));
const User = mongoose.model('User', new mongoose.Schema({ _id: String, username: { type: String, unique: true }, hash: String, role: String, active: Boolean, v: Number }));
await User.init();
await State.updateOne({ _id: 'main' }, { $setOnInsert: { data: defaults, version: 1 } }, { upsert: true });
// one-time upgrade of existing data: one person per shift
const s = await State.findById('main').lean();
if (!s.data.published) {
  for (const k of 'ABC') s.data.settings.shifts[k].need = 1;
  s.data.published = {};
  await State.updateOne({ _id: 'main' }, { data: s.data, version: s.version + 1 });
}
// move existing data to the A, B, C, General pattern (runs once)
const cur = await State.findById('main').lean();
if (!cur.data.settings.shifts.G) {
  Object.assign(cur.data.settings.shifts, { A: { time: '06:00-14:00', need: 1 }, B: { time: '14:00-22:00', need: 1 }, C: { time: '22:00-06:00', need: 1 }, G: { time: '10:00-17:00', need: 0 } });
  for (const r of Object.values(cur.data.rosters || {})) for (const d of Object.values(r)) d.G ||= [];
  await State.updateOne({ _id: 'main' }, { data: cur.data, version: cur.version + 1 });
}
const out = u => u && { ...u, id: u._id };
const users = {
  byId: async id => out(await User.findById(String(id)).lean()),
  byName: async username => out(await User.findOne({ username }).lean()),
  hasAdmin: async () => !!await User.exists({ role: 'admin' }),
  list: async () => (await User.find().lean()).map(out),
  create: ({ id, ...u }) => User.create({ _id: id, ...u }),
  update: (id, patch) => User.updateOne({ _id: id }, patch)
};
const store = {
  get: () => State.findById('main').lean(),
  put: async (data, version) => (await State.updateOne({ _id: 'main', version }, { data, version: version + 1 })).modifiedCount === 1
};
createApp(store, users, { secret: JWT_SECRET, setupKey: SETUP_KEY })
  .listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });