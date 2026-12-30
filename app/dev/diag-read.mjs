#!/usr/bin/env node
// Reads the headset's /__diag reports back from the Space's request log and writes the
// pictures of the app's own layer as JPEGs.
//   node dev/diag-read.mjs [--since 30m|2h|<ISO time>] [--out <dir>]
// Prints one line per report (build, session, kind, data) and the paths of the pictures.
// Needs the sf CLI signed in (sf whoami). Reads only; never publishes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SPACE = 'spc_faf94500d20b4e979a35db4ede374b64';
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const sinceArg = opt('--since', '1h');
const out = opt('--out', 'artifacts/diag');
const rel = /^(\d+)([mh])$/.exec(sinceArg);
const since = rel ? new Date(Date.now() - Number(rel[1]) * (rel[2] === 'h' ? 3600e3 : 60e3)).toISOString() : new Date(sinceArg).toISOString();

const rows = [];
let cursor = null;
for (let page = 0; page < 40; page++) {
  const cmd = ['logs', SPACE, 'access', '--json', '--limit', '100', '--since', since];
  if (cursor) cmd.push('--cursor', cursor);
  let res;
  try { res = JSON.parse(execFileSync('sf', cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 })); }
  catch (e) { const t = String(e.stdout || e.stderr || e.message); try { res = JSON.parse(t); } catch { console.error('sf logs failed:', t.slice(0, 300)); process.exit(1); } }
  if (res.error) { console.error('sf logs:', res.error.message); process.exit(1); }
  for (const r of res.data) if (r.path?.startsWith('/__diag?')) rows.push(r);
  cursor = res.pagination?.nextCursor;
  if (!res.pagination?.hasMore || !cursor) break;
}

rows.sort((a, b) => a.ts.localeCompare(b.ts));
const pics = new Map(); // `${session}:${p}` -> { info, parts[] }
for (const r of rows) {
  const q = new URLSearchParams(r.path.slice('/__diag?'.length));
  const kind = q.get('k');
  let d; try { d = JSON.parse(q.get('d') ?? '{}'); } catch { d = { raw: q.get('d') }; }
  // Anyone can send these requests: accept only what the app itself sends.
  const okId = typeof d.s === 'string' && /^[a-z0-9]{1,12}$/.test(d.s);
  const okNum = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if ((kind === 'pic' || kind === 'pic-info') && !(okId && okNum(d.p, 99) && okNum(d.n, 8) && (kind === 'pic-info' || (okNum(d.i, 7) && d.i < d.n && typeof d.c === 'string' && /^[A-Za-z0-9+/=]*$/.test(d.c))))) {
    console.log(`${r.ts} ignored a malformed ${kind}`); continue;
  }
  const key = `${d.s}:${d.p}`;
  if (kind === 'pic') { const e = pics.get(key) ?? { parts: [] }; e.parts[d.i] = d.c; e.n = d.n; pics.set(key, e); continue; }
  if (kind === 'pic-info') { const e = pics.get(key) ?? { parts: [] }; e.info = d; e.ts = r.ts; pics.set(key, e); }
  const { b, s, t, ...rest } = d;
  console.log(`${r.ts} ${b} ${s} ${kind} ${JSON.stringify(rest)}`);
}
if (pics.size) mkdirSync(out, { recursive: true });
for (const [key, e] of pics) {
  const have = e.parts.filter(Boolean).length;
  if (!e.n || have < e.n) { console.log(`picture ${key}: ${have}/${e.n ?? '?'} pieces arrived, skipped`); continue; }
  const file = join(out, `${(e.ts ?? '').replace(/[^0-9TZ]/g, '-')}-${key.replace(':', '-')}.jpg`);
  writeFileSync(file, Buffer.from(e.parts.join(''), 'base64'));
  console.log(`picture ${key} (${e.info?.src}, ${Math.round((e.info?.cov ?? 0) * 100)}% drawn) -> ${file}`);
}
if (!rows.length) console.log(`no /__diag reports since ${since}`);
