// Klasifikasi funnel TOFU/MOFU/BOFU berbasis video (caption + CTA + transkrip suara).
//
// Pakai:  node --env-file=.env scripts/funnel-ai-tag.mjs [--limit=N] [--download-only]
//
// Env:
//   yt-dlp             wajib (pip install yt-dlp), untuk ambil audio dari link TikTok
//   GROQ_API_KEY       opsional, transkrip suara lewat Groq Whisper (diutamakan bila ada)
//   OPENAI_API_KEY     opsional, transkrip suara lewat OpenAI Whisper. WHISPER_BASE_URL bisa diganti.
//   ANTHROPIC_API_KEY  opsional, klasifikasi tahap funnel
// Tanpa key, step terkait dilewati dan kolomnya dikosongkan.
//
// Input : data/raw/funnel-review/sampel-tag-30.csv
// Output: data/raw/funnel-review/hasil-transkrip-30.csv (tag_ai, confidence, alasan, dibandingkan tag_karin bila sudah diisi)

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const GROQ_KEY = process.env.GROQ_API_KEY || '';
// Groq dipakai bila ada GROQ_API_KEY, selain itu OpenAI. Model bisa diganti lewat WHISPER_MODEL.
const OPENAI_KEY = GROQ_KEY || process.env.OPENAI_API_KEY || '';
const WHISPER_BASE = process.env.WHISPER_BASE_URL || (GROQ_KEY ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1');
const WHISPER_MODEL = process.env.WHISPER_MODEL || (GROQ_KEY ? 'whisper-large-v3-turbo' : 'whisper-1');
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.FUNNEL_MODEL || 'claude-haiku-5-5';

const args = new Map(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const LIMIT = Number(args.get('limit') || 0);
const DOWNLOAD_ONLY = args.has('download-only');
const ALL = args.has('all'); // semua video dari NocoDB, bukan hanya sampel

const IN_CSV = 'data/raw/funnel-review/sampel-tag-30.csv';
const OUT_CSV = ALL ? 'data/raw/funnel-review/hasil-transkrip-all.csv' : 'data/raw/funnel-review/hasil-transkrip-30.csv';
const RUBRIC = fs.readFileSync('data/raw/funnel-review/rubrik-v1.1.md', 'utf8');
const CACHE = path.resolve('scripts/.cache/funnel');
fs.mkdirSync(CACHE, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// CSV parser sederhana (mendukung kutip ganda dan koma/baris baru di dalam kutip).
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

// treg tidak lagi mengirim URL mp4, jadi audio diambil dari link TikTok lewat yt-dlp.
// Hasilnya file audio (mp3/m4a) yang langsung bisa dikirim ke Whisper, tanpa ffmpeg.
function downloadVideo(videoId) {
  const existing = fs.readdirSync(CACHE).find((f) => f.startsWith(`${videoId}.`) && /\.(mp3|m4a|mp4|webm)$/.test(f));
  if (existing) return path.join(CACHE, existing);
  spawnSync('python', ['-m', 'yt_dlp', '-q', '--no-warnings', '-f', 'bestaudio/best', '-o', path.join(CACHE, '%(id)s.%(ext)s'),
    `https://www.tiktok.com/@scentplus/video/${videoId}`], { stdio: 'ignore' });
  const got = fs.readdirSync(CACHE).find((f) => f.startsWith(`${videoId}.`) && /\.(mp3|m4a|mp4|webm)$/.test(f));
  return got ? path.join(CACHE, got) : '';
}

// Whisper sering "berhalusinasi" frasa umum saat audio hanya musik atau hening.
// Frasa-frasa ini dibuang; kalau tidak ada sisa ucapan, transkrip dianggap kosong.
const HALLUCINATION =
  /terima kasih( telah menonton)?|sampai jumpa( di video selanjutnya)?|selamat menikmati|sub indo by \S+|intro|subtitle by \S+|jangan lupa subscribe|thanks for watching/gi;

function cleanTranscript(text) {
  const rest = text.replace(HALLUCINATION, ' ').replace(/[\s.,!?-]+/g, ' ').trim();
  return rest.length >= 15 ? text.trim() : '';
}

async function transcribe(videoId, file) {
  const cacheFile = path.join(CACHE, `${videoId}.txt`);
  if (fs.existsSync(cacheFile)) return fs.readFileSync(cacheFile, 'utf8');
  if (!OPENAI_KEY || !file) return '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const form = new FormData();
    form.append('model', WHISPER_MODEL);
    form.append('language', 'id');
    form.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
    const res = await fetch(`${WHISPER_BASE}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_KEY}` },
      body: form,
    });
    if (res.status === 429) { // kena batas laju, tunggu lalu coba lagi
      const wait = Number(res.headers.get('retry-after')) || 15 * (attempt + 1);
      console.warn(`  batas laju, tunggu ${wait} detik`);
      await sleep(wait * 1000);
      continue;
    }
    if (!res.ok) { console.warn(`  transkrip gagal ${videoId}: ${res.status}`); return ''; }
    const text = cleanTranscript((await res.json()).text || '');
    fs.writeFileSync(cacheFile, text, 'utf8');
    return text;
  }
  return '';
}

async function classify(r, transcript) {
  if (!ANTHROPIC_KEY) return null;
  const prompt = `Kamu menandai tahap funnel konten TikTok brand parfum Scentplus.
Ikuti rubrik ini (tentukan dari TUJUAN UTAMA video, bukan dari angka performa):

${RUBRIC}

Data video:
- Caption: ${r.caption}
- CTA yang diinput tim: ${r.cta}
- Produk terkait: ${r.produk}
- Transkrip suara: ${transcript || '(tidak tersedia)'}

Balas HANYA JSON: {"tag":"TOFU|MOFU|BOFU|Perlu Review","confidence":0-1,"alasan":"satu kalimat Indonesia"}`;
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 300, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) { console.warn(`  klasifikasi gagal ${r.id}: ${res.status}`); return null; }
  const text = (await res.json()).content?.[0]?.text || '';
  try { return JSON.parse(text.match(/\{[\s\S]*\}/)[0]); } catch { return null; }
}

async function main() {
  let items;
  if (ALL) {
    const base = process.env.NOCODB_URL, token = process.env.NOCODB_TOKEN;
    if (!base || !token) throw new Error('NOCODB_URL / NOCODB_TOKEN belum diset');
    const rows = [];
    for (let off = 0; ; off += 200) {
      const r = await fetch(`${base}/api/v2/tables/mzq0zxoskr7u3i3/records?limit=200&offset=${off}&fields=video_id,title,cta,product_name,funnel_tag`, { headers: { 'xc-token': token } });
      const j = await r.json();
      rows.push(...j.list);
      if (j.pageInfo?.isLastPage !== false || !j.list.length) break;
    }
    items = rows.map((r) => ({ id: String(r.video_id), caption: r.title || '', cta: r.cta || '', produk: r.product_name || '', otomatis: r.funnel_tag || '', karin: '' }));
  } else {
    const [header, ...data] = parseCsv(fs.readFileSync(IN_CSV, 'utf8'));
    const col = (n) => header.findIndex((h) => h.startsWith(n));
    items = data.map((c) => ({
      id: c[col('video_id')], caption: c[col('judul_caption')], cta: c[col('cta')], produk: c[col('produk')],
      otomatis: c[col('tag_otomatis')], karin: c[col('tag_karin')] || '',
    }));
  }
  if (LIMIT) items = items.slice(0, LIMIT);

  const out = [['video_id', 'tag_otomatis', 'tag_ai', 'confidence', 'alasan', 'tag_karin', 'transkrip']];
  for (const r of items) {
    process.stdout.write(`${r.id} `);
    const file = downloadVideo(r.id);
    process.stdout.write(file ? 'audio ok ' : 'audio GAGAL ');
    if (DOWNLOAD_ONLY) { console.log(); continue; }
    const transcript = await transcribe(r.id, file);
    const ai = await classify(r, transcript);
    console.log(`transkrip=${transcript ? 'ya' : 'kosong'} ai=${ai?.tag ?? '-'}`);
    out.push([r.id, r.otomatis, ai?.tag ?? '', ai?.confidence ?? '', ai?.alasan ?? '', r.karin, ALL ? transcript : transcript.slice(0, 300)]);
  }
  if (!DOWNLOAD_ONLY) {
    fs.writeFileSync(OUT_CSV, '\uFEFF' + out.map((r) => r.map(csvCell).join(',')).join('\n'), 'utf8');
    console.log(`\nHasil: ${OUT_CSV}`);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
