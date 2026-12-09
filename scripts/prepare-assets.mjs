import { createWriteStream, existsSync, mkdirSync, cpSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'public', 'models');
const dracoOut = path.join(root, 'public', 'draco');
mkdirSync(outDir, { recursive: true });

function log(tag, msg) { console.log(`[assets] ${tag.padEnd(8)} ${msg}`); }

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
  const size = statSync(dest).size;
  if (size < 2048) throw new Error(`file too small (${size} bytes), likely an error page`);
  return size;
}

const manifest = JSON.parse(await readFile(path.join(root, 'assets.manifest.json'), 'utf8'));
let missing = 0;

for (const m of manifest.models) {
  const dest = path.join(outDir, m.file);
  if (existsSync(dest) && statSync(dest).size > 2048) { log('cached', m.file); continue; }
  if (!m.url) { log('skip', `${m.file} (no url, procedural fallback)`); missing++; continue; }
  try {
    const size = await download(m.url, dest);
    log('ok', `${m.file} (${(size / 1024).toFixed(0)} KB)`);
  } catch (e) {
    missing++;
    log('WARN', `${m.file} failed: ${e.message} -> procedural fallback will be used`);
    if (m.required) { console.error('[assets] required asset missing, aborting'); process.exit(1); }
  }
}

// Local DRACO decoder so compressed GLBs work offline inside the APK
try {
  const src = path.join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf');
  if (existsSync(src)) { cpSync(src, dracoOut, { recursive: true }); log('ok', 'draco decoder copied'); }
} catch (e) { log('WARN', `draco copy failed: ${e.message}`); }

log('done', missing ? `${missing} asset(s) using fallback` : 'all assets present');
