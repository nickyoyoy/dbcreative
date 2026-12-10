import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

function loadDotEnv() {
  const envPath = path.resolve('.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadDotEnv();

const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const NOCODB_URL =
  process.env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
const NOCODB_TOKEN = process.env.NOCODB_TOKEN || '';
const VIDEOS_TABLE_ID = 'mzq0zxoskr7u3i3';

const RUBRIC = fs.readFileSync('data/raw/funnel-review/rubrik-v1.1.md', 'utf8');
const CACHE = path.resolve('scripts/.cache/funnel');
fs.mkdirSync(CACHE, { recursive: true });

const HALLUCINATION =
  /terima kasih( telah menonton)?|sampai jumpa( di video selanjutnya)?|selamat menikmati|sub indo by \S+|intro|subtitle by \S+|jangan lupa subscribe|thanks for watching/gi;

function cleanTranscript(text) {
  const rest = String(text || '')
    .replace(HALLUCINATION, ' ')
    .replace(/[\s.,!?-]+/g, ' ')
    .trim();
  return rest.length >= 15 ? String(text).trim() : '';
}

function downloadAudioAsync(videoId) {
  return new Promise((resolve) => {
    const existing = fs
      .readdirSync(CACHE)
      .find((f) => f.startsWith(`${videoId}.`) && /\.(mp3|m4a|mp4|webm)$/.test(f));
    if (existing) return resolve(path.join(CACHE, existing));

    const proc = spawn(
      'python',
      [
        '-m',
        'yt_dlp',
        '-q',
        '--no-warnings',
        '-f',
        'bestaudio/best',
        '-o',
        path.join(CACHE, '%(id)s.%(ext)s'),
        `https://www.tiktok.com/@scentplus/video/${videoId}`,
      ],
      { stdio: 'ignore' }
    );

    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch {
        // ignore
      }
      resolve('');
    }, 25000);

    proc.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });

    proc.on('close', () => {
      clearTimeout(timer);
      const got = fs
        .readdirSync(CACHE)
        .find((f) => f.startsWith(`${videoId}.`) && /\.(mp3|m4a|mp4|webm)$/.test(f));
      resolve(got ? path.join(CACHE, got) : '');
    });
  });
}

async function transcribeAudio(videoId, audioPath) {
  const cacheFile = path.join(CACHE, `${videoId}.txt`);
  if (fs.existsSync(cacheFile)) return fs.readFileSync(cacheFile, 'utf8');
  if (!GROQ_API_KEY || !audioPath) return '';

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * attempt));
      const form = new FormData();
      form.append('file', new Blob([fs.readFileSync(audioPath)]), path.basename(audioPath));
      form.append('model', 'whisper-large-v3-turbo');
      form.append('language', 'id');

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
        body: form,
      });
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      if (!res.ok) return '';
      const json = await res.json();
      const cleaned = cleanTranscript(json.text || '');
      fs.writeFileSync(cacheFile, cleaned);
      return cleaned;
    } catch {
      // retry
    }
  }
  return '';
}

async function classifyWithGroq(video, transcript, manualExamplesText = '') {
  const prompt = [
    'Klasifikasikan video TikTok @scentplus ini ke salah satu tahap: TOFU, MOFU, atau BOFU berdasarkan rubrik berikut.',
    '',
    RUBRIC,
    ...(manualExamplesText
      ? [
          '',
          'CONTOH KOREKSI RESMI TIM (PRIORITASKAN POLA KEPUTUSAN INI):',
          manualExamplesText,
        ]
      : []),
    '',
    'DATA VIDEO:',
    `- Caption/Title: ${video.title || ''}`,
    `- Produk: ${video.productName || ''}`,
    `- CTA terdata: ${video.cta || ''}`,
    `- Transkrip suara: ${transcript || '(kosong / musik saja)'}`,
    '',
    'Jawab HANYA dengan JSON valid: {"tag":"TOFU"|"MOFU"|"BOFU","reason":"alasan singkat max 15 kata dalam bahasa Indonesia"}',
  ].join('\n');

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1200 * attempt));
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'openai/gpt-oss-120b',
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Kamu adalah analis konten kreatif TikTok parfum Scentplus. Ikuti rubrik dengan ketat dan balas hanya JSON.',
            },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      if (!res.ok) continue;
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || '{}';
      const parsed = JSON.parse(content);
      const tag = ['TOFU', 'MOFU', 'BOFU'].includes(parsed.tag) ? parsed.tag : 'TOFU';
      const reason = String(parsed.reason || 'Klasifikasi AI dari caption dan transkrip').slice(
        0,
        140
      );
      return { tag, reason };
    } catch {
      // retry
    }
  }
  return { tag: 'TOFU', reason: 'Fallback default AI' };
}

function buildManualExamplesText(nocoRows, jsonVideos) {
  const byId = new Map();
  for (const v of jsonVideos) {
    if (v.funnelSource === 'manual' && ['TOFU', 'MOFU', 'BOFU'].includes(v.funnelTag)) {
      byId.set(String(v.id), {
        title: String(v.title || '').replace(/\s+/g, ' ').slice(0, 110),
        product: String(v.productName || ''),
        tag: v.funnelTag,
      });
    }
  }
  for (const r of nocoRows) {
    if (r.funnel_source === 'manual' && ['TOFU', 'MOFU', 'BOFU'].includes(r.funnel_tag)) {
      byId.set(String(r.video_id), {
        title: String(r.title || '').replace(/\s+/g, ' ').slice(0, 110),
        product: String(r.product_name || ''),
        tag: r.funnel_tag,
      });
    }
  }
  const picked = [];
  for (const stage of ['TOFU', 'MOFU', 'BOFU']) {
    const matches = [...byId.values()].filter((x) => x.tag === stage).slice(0, 5);
    picked.push(...matches);
  }
  return picked
    .map((ex, idx) => `${idx + 1}. [${ex.tag}] Caption: "${ex.title}" | Produk: ${ex.product || '-'}`)
    .join('\n');
}

async function main() {
  if (!GROQ_API_KEY) throw new Error('GROQ_API_KEY wajib ada di .env');

  const jsonPath = path.resolve('public/data/scentplus-real-nov2026.json');
  const dataset = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const targets = dataset.videos.filter((v) => !v.funnelTag);
  console.log(`Found ${targets.length} videos without funnelTag.`);
  if (targets.length === 0) return;

  let nocoRows = [];
  if (NOCODB_TOKEN) {
    try {
      const nocoRes = await fetch(
        `${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records?limit=1000`,
        { headers: { 'xc-token': NOCODB_TOKEN }, signal: AbortSignal.timeout(10000) }
      );
      if (nocoRes.ok) {
        const nocoJson = await nocoRes.json();
        nocoRows = nocoJson.list || [];
      }
    } catch (err) {
      console.warn('Peringatan: gagal ambil contoh koreksi manual dari NocoDB:', err.message);
    }
  }

  const manualExamplesText = buildManualExamplesText(nocoRows, dataset.videos);
  console.log(`Loaded manual few-shot examples: ${manualExamplesText ? manualExamplesText.split('\n').length : 0}`);

  const results = new Map();
  const CONCURRENCY = 4;
  let done = 0;

  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (v) => {
        const audio = await downloadAudioAsync(v.id);
        const transcript = await transcribeAudio(v.id, audio);
        const cls = await classifyWithGroq(v, transcript, manualExamplesText);
        results.set(v.id, cls);
        done++;
        if (done % 10 === 0 || done === targets.length) {
          console.log(`Progress: ${done}/${targets.length}`);
        }
      })
    );
  }

  // Apply to JSON
  for (const v of dataset.videos) {
    const res = results.get(v.id);
    if (res) {
      v.funnelTag = res.tag;
      v.funnelSource = 'ai';
      v.funnelReason = res.reason;
    }
  }
  fs.writeFileSync(jsonPath, JSON.stringify(dataset, null, 2) + '\n');

  // Apply to NocoDB
  let nocoUpdated = 0;
  if (NOCODB_TOKEN && nocoRows.length > 0) {
    try {
      const toPatch = [];
      for (const row of nocoRows) {
        const cls = results.get(String(row.video_id));
        if (cls && row.funnel_source !== 'manual') {
          toPatch.push({
            Id: row.Id,
            funnel_tag: cls.tag,
            funnel_source: 'ai',
            funnel_reason: cls.reason,
          });
        }
      }
      for (let i = 0; i < toPatch.length; i += 50) {
        const chunk = toPatch.slice(i, i + 50);
        const pRes = await fetch(`${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records`, {
          method: 'PATCH',
          headers: { 'xc-token': NOCODB_TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(10000),
        });
        if (pRes.ok) nocoUpdated += chunk.length;
      }
    } catch (err) {
      console.warn('Peringatan: NocoDB timeout/down saat simpan funnel tag:', err.message);
    }
  }

  const dist = {};
  for (const [, r] of results) dist[r.tag] = (dist[r.tag] || 0) + 1;
  console.log(`Tagged ${results.size} videos! Distribution:`, dist, '| NocoDB updated:', nocoUpdated);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
