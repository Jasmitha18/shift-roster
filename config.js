// Loads the .env beside this file. Values are taken literally (so # is allowed)
// and win over old variables left in the terminal.
import { readFileSync, existsSync } from 'node:fs';
const file = new URL('./.env', import.meta.url);
if (!existsSync(file)) throw Error('No .env file in the project folder. Copy .env.example to .env (check it is not named .env.txt).');
for (const line of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, '$2');
}
