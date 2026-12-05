// Masukkan tag funnel hasil AI ke NocoDB (tabel videos).
//
// Pakai:
//   node --env-file=.env scripts/import-funnel-ai-tags.mjs           (dry-run, tidak menulis apa pun)
//   node --env-file=.env scripts/import-funnel-ai-tags.mjs --apply   (buat kolom bila belum ada, lalu tulis tag)
//   Tambahkan --file=<path csv> untuk memakai file hasil lain (default hasil-ai-30.csv)
//
// Sumber : data/raw/funnel-review/hasil-ai-30.csv (kolom video_id, tag_ai, alasan)
// Aturan : tag yang sudah dikoreksi manual (funnel_source = manual) tidak ditimpa.
//          Baris dengan tag_ai kosong dilewati.

import fs from 'node:fs';

const URL_BASE = process.env.NOCODB_URL || '';
const TOKEN = process.env.NOCODB_TOKEN || '';
const TABLE_ID = 'mzq0zxoskr7u3i3';
const APPLY = process.argv.includes('--apply');
const VALID = new Set(['TOFU', 'MOFU', 'BOFU', 'Perlu Review']);

if (!URL_BASE || !TOKEN) throw new Error('NOCODB_URL / NOCODB_TOKEN belum diset (pakai --env-file=.env)');

async function api(endpoint, options = {}) {
  const res = await fetch(`${URL_BASE}${endpoint}`, {
    ...options,
    headers: { 'xc-token': TOKEN, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`NocoDB ${res.status} ${endpoint}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

function parseCsv(text) {
  const rows = []; let row = [], c = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(c); c = ''; if (row.some((x) => x)) rows.push(row); row = []; }
    else c += ch;
  }
  if (c || row.length) { row.push(c); rows.push(row); }
  return rows;
}

const fileArg = process.argv.find((a) => a.startsWith('--file='));
const CSV_PATH = fileArg ? fileArg.slice(7) : 'data/raw/funnel-review/hasil-ai-30.csv';
const [header, ...data] = parseCsv(fs.readFileSync(CSV_PATH, 'utf8'));
const idx = (n) => header.indexOf(n);
const tags = data
  .map((r) => ({ id: r[idx('video_id')], tag: r[idx('tag_ai')], reason: r[idx('alasan')] }))
  .filter((t) => VALID.has(t.tag));
console.log(`Tag AI siap diimpor: ${tags.length}`);

const meta = await api(`/api/v2/meta/tables/${TABLE_ID}`);
const have = new Set(meta.columns.map((c) => c.title));
const need = ['funnel_tag', 'funnel_source', 'funnel_reason'].filter((c) => !have.has(c));
console.log(need.length ? `Kolom yang akan dibuat: ${need.join(', ')}` : 'Kolom funnel sudah ada');

const records = [];
let offset = 0;
for (;;) {
  const page = await api(`/api/v2/tables/${TABLE_ID}/records?limit=200&offset=${offset}`);
  records.push(...page.list);
  if (page.pageInfo?.isLastPage !== false || page.list.length === 0) break;
  offset += 200;
}
const byVideo = new Map(records.map((r) => [String(r.video_id), r]));

const updates = [];
let missing = 0, protectedManual = 0;
for (const t of tags) {
  const rec = byVideo.get(t.id);
  if (!rec) { missing++; continue; }
  if (rec.funnel_source === 'manual') { protectedManual++; continue; }
  updates.push({ Id: rec.Id, funnel_tag: t.tag, funnel_source: 'ai', funnel_reason: t.reason });
}
console.log(`Akan ditulis: ${updates.length} | tidak ada di NocoDB: ${missing} | dilindungi (manual): ${protectedManual}`);

if (!APPLY) { console.log('\nDry-run selesai. Tambahkan --apply untuk menulis ke NocoDB.'); process.exit(0); }

for (const title of need) {
  await api(`/api/v2/meta/tables/${TABLE_ID}/columns`, {
    method: 'POST',
    body: JSON.stringify({ title, column_name: title, uidt: 'SingleLineText' }),
  });
  console.log(`Kolom dibuat: ${title}`);
}
for (let i = 0; i < updates.length; i += 50) {
  await api(`/api/v2/tables/${TABLE_ID}/records`, { method: 'PATCH', body: JSON.stringify(updates.slice(i, i + 50)) });
}
console.log(`Selesai: ${updates.length} tag AI tertulis.`);
