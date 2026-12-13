#!/usr/bin/env node
// Exports Particles Library effects for loadUnityEffect: one <psId>.json per effect (the pp-luna bundle and its DTO schema
// from the library's local API) and the textures it uses in textures/ (content-addressed, shared by every effect), so
// the game needs no API. index.json lists what the folder holds.
//
//   node tools/export-effects.mjs --out public/effects 850982d1fde2 1a2b3c4d5e6f …
//   node tools/export-effects.mjs --out public/effects --list ids.txt      (one psId per line, # comments)
//
// API: --api (default $PP_API_URL or http://127.0.0.1:47821); key: $PP_API_KEY, or the file --key-file / $PP_API_KEY_FILE.
// Node 18+.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const out = opt('--out');
const api = (opt('--api') || process.env.PP_API_URL || 'http://127.0.0.1:47821').replace(/\/$/, '');
const keyFile = opt('--key-file') || process.env.PP_API_KEY_FILE;
const list = opt('--list');
const ids = [...args];
if (list) ids.push(...fs.readFileSync(list, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean));
if (!out || !ids.length || ids.some((id) => !/^[0-9a-f]{12}$/.test(id))) {
  console.error('usage: node tools/export-effects.mjs --out <dir> [--api <url>] [--key-file <file>] [--list <file>] <psId>…');
  process.exit(2);
}
const key = (process.env.PP_API_KEY || (keyFile ? fs.readFileSync(keyFile, 'utf8') : '')).trim();
if (!key) {
  console.error('No API key: set PP_API_KEY, or PP_API_KEY_FILE / --key-file to the local API credential file.');
  process.exit(2);
}

async function get(p) {
  const r = await fetch(api + p, { headers: { Authorization: 'Bearer ' + key } });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}

const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

fs.mkdirSync(path.join(out, 'textures'), { recursive: true });
const indexFile = path.join(out, 'index.json');
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { effects: {} };
const schema = await (await get('/v1/luna/schema')).json();
const fetched = new Map(); // API file path → texture path in out
let failed = 0;

for (const psId of ids) {
  try {
    const bundle = await (await get(`/v1/ps/${psId}/luna`)).json();
    for (const [k, t] of Object.entries(bundle.textures || {})) {
      if (!t || !t.url || t.url.startsWith('data:')) continue;
      if (!fetched.has(t.url)) {
        const r = await get(t.url);
        const bytes = Buffer.from(await r.arrayBuffer());
        const type = (r.headers.get('content-type') || '').split(';')[0].trim();
        const ext = EXT[type] || path.extname(t.name || '') || '.png';
        const file = 'textures/' + crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 16) + ext;
        if (!fs.existsSync(path.join(out, file))) fs.writeFileSync(path.join(out, file), bytes);
        fetched.set(t.url, file);
      }
      bundle.textures[k] = { ...t, url: fetched.get(t.url) };
    }
    // Only the shaders' names are read at runtime (the GLSL is in `programs`); their Unity sources stay behind.
    for (const [k, s] of Object.entries(bundle.shaders || {})) bundle.shaders[k] = { name: s && s.name };
    const file = `${psId}.json`;
    fs.writeFileSync(path.join(out, file), JSON.stringify({ format: 'babylon-unity-particles/effect', version: 1, psId, name: bundle.name, schema, bundle }));
    index.effects[psId] = { name: bundle.name, file, exportedAt: new Date().toISOString() };
    const warnings = bundle.warnings || [];
    console.log(`${psId}  ${bundle.name}  → ${file}${warnings.length ? `  (${warnings.length} warning${warnings.length > 1 ? 's' : ''})` : ''}`);
    for (const w of warnings) console.log('    ! ' + w);
  } catch (e) {
    failed++;
    console.error(`${psId}  FAILED: ${e.message}`);
  }
}
fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
console.log(`${ids.length - failed}/${ids.length} exported to ${out} (${fetched.size} textures fetched)`);
process.exit(failed ? 1 : 0);
