// Loads the .env beside this file. Values are taken literally (so # is allowed)
// and win over old variables left in the terminal.

import { readFileSync, existsSync } from 'node:fs';
const file = new URL('./.env', import.meta.url);
// online hosts have no .env file: their own environment settings are used
if (existsSync(file)) for (const line of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, '$2');
}
