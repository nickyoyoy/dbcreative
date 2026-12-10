import fs from 'node:fs';
import path from 'node:path';

const TREG_TOKEN = process.env.TREG_TOKEN || '';
const NOCODB_URL =
  process.env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
const NOCODB_TOKEN = process.env.NOCODB_TOKEN || '';
const VIDEOS_TABLE_ID = 'mzq0zxoskr7u3i3';

const COVERS_DIR = path.resolve('public/covers');
fs.mkdirSync(COVERS_DIR, { recursive: true });

function pickBrowserFriendlyUrl(urlList) {
  if (!Array.isArray(urlList) || urlList.length === 0) return '';
  const jpeg = urlList.find((u) => /\.(jpeg|jpg|webp|png|image)(\?|$)/i.test(u));
  if (jpeg) return jpeg;
  const nonHeic = urlList.find((u) => !/\.heic(\?|$)/i.test(u));
  return nonHeic || '';
}

async function downloadImage(url, destPath) {
  if (!url || /\.heic(\?|$)/i.test(url)) return false;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://www.tiktok.com/',
      },
    });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('heic') || ct.includes('text/html')) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1500) return false;
    fs.writeFileSync(destPath, buf);
    return true;
  } catch {
    return false;
  }
}

async function fetchDetailFromTreg(vid) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 800 * attempt));
      const res = await fetch('https://treg.to/call/treg.tiktok.video.detail', {
        method: 'POST',
        headers: {
          'X-Treg-Token': TREG_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ video_id: vid }),
      });
      if (!res.ok) continue;
      const d = await res.json();
      const vObj = d?.output?.video;
      if (!vObj) continue;

      const candidates = [
        typeof vObj?.cover === 'string' ? vObj.cover : '',
        typeof vObj?.origin_cover === 'string' ? vObj.origin_cover : '',
        typeof vObj?.dynamic_cover === 'string' ? vObj.dynamic_cover : '',
        pickBrowserFriendlyUrl(vObj?.video?.cover?.url_list),
        pickBrowserFriendlyUrl(vObj?.video?.origin_cover?.url_list),
        pickBrowserFriendlyUrl(vObj?.video?.ai_dynamic_cover?.url_list),
        pickBrowserFriendlyUrl(vObj?.video?.dynamic_cover?.url_list),
      ].filter(Boolean);

      const st = vObj.statistics || vObj.stats || {};
      const interactions =
        Number(st.digg_count ?? st.diggCount ?? 0) +
        Number(st.comment_count ?? st.commentCount ?? 0) +
        Number(st.share_count ?? st.shareCount ?? 0) +
        Number(st.collect_count ?? st.collectCount ?? 0);

      return { candidates, interactions };
    } catch {
      // retry
    }
  }
  return null;
}

async function runPool(items, concurrency, fn) {
  const results = [];
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

async function main() {
  const datasetPath = 'public/data/scentplus-real-nov2026.json';
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  const videos = dataset.videos || [];

  const tregCache = {};
  if (fs.existsSync('scripts/scentplus-treg-videos.json')) {
    for (const item of JSON.parse(fs.readFileSync('scripts/scentplus-treg-videos.json', 'utf8'))) {
      tregCache[String(item.postId)] = item;
    }
  }

  console.log(`Processing thumbnails for all ${videos.length} indexed videos...`);
  let okLocal = 0;
  let fetchedTreg = 0;
  let failed = 0;
  const failedIds = [];
  const interactionUpdates = {};

  await runPool(videos, 3, async (v) => {
    const vid = String(v.id);
    const dest = path.join(COVERS_DIR, `${vid}.jpg`);

    // 1. Already cached locally
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1500) {
      v.coverUrl = `/covers/${vid}.jpg`;
      okLocal++;
      return;
    }

    // 2. Try existing remote URL or treg cache URL
    const existingUrl = v.coverUrl?.startsWith('http')
      ? v.coverUrl
      : tregCache[vid]?.cover || '';
    if (existingUrl && (await downloadImage(existingUrl, dest))) {
      v.coverUrl = `/covers/${vid}.jpg`;
      okLocal++;
      return;
    }

    // 3. Fetch fresh detail from treg.to
    const detail = await fetchDetailFromTreg(vid);
    if (detail) {
      if (detail.interactions > 0) {
        interactionUpdates[vid] = detail.interactions;
        if (!v.interactions || detail.interactions > v.interactions) {
          v.interactions = detail.interactions;
        }
      }
      for (const url of detail.candidates) {
        if (await downloadImage(url, dest)) {
          v.coverUrl = `/covers/${vid}.jpg`;
          fetchedTreg++;
          return;
        }
      }
    }

    failed++;
    failedIds.push(vid);
  });

  console.log(
    `Thumbnails ready: ${okLocal + fetchedTreg}/${videos.length} (cached/direct: ${okLocal}, fetched via treg: ${fetchedTreg}, failed/deleted on TikTok: ${failed})`
  );
  if (failedIds.length > 0) {
    console.log('Failed IDs (sample):', failedIds.slice(0, 15));
  }

  // Save updated local dataset JSON
  fs.writeFileSync(datasetPath, JSON.stringify(dataset, null, 2), 'utf8');
  console.log('Updated public/data/scentplus-real-nov2026.json');

  // Sync local /covers/<id>.jpg + interactions to NocoDB
  const nocoRes = await fetch(
    `${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records?limit=500`,
    { headers: { 'xc-token': NOCODB_TOKEN } }
  );
  if (!nocoRes.ok) {
    console.error('Failed to read NocoDB:', nocoRes.status);
    return;
  }
  const nocoRows = (await nocoRes.json()).list || [];
  const videoById = new Map(videos.map((v) => [String(v.id), v]));

  const patches = [];
  for (const r of nocoRows) {
    const vid = String(r.video_id);
    const v = videoById.get(vid);
    if (!v) continue;
    const desiredCover = v.coverUrl || '';
    const desiredInteractions = interactionUpdates[vid] || Number(r.interactions || 0);
    if (
      (desiredCover && r.cover_url !== desiredCover) ||
      (desiredInteractions > 0 && Number(r.interactions) !== desiredInteractions)
    ) {
      patches.push({
        Id: r.Id,
        cover_url: desiredCover || r.cover_url,
        interactions: desiredInteractions,
      });
    }
  }

  console.log(`Patching ${patches.length} records in NocoDB...`);
  for (let i = 0; i < patches.length; i += 50) {
    const chunk = patches.slice(i, i + 50);
    const pr = await fetch(`${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records`, {
      method: 'PATCH',
      headers: {
        'xc-token': NOCODB_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(chunk),
    });
    if (!pr.ok) {
      console.error('NocoDB patch error:', await pr.text());
    }
  }
  console.log('NocoDB synced with permanent local cover paths!');
}

main().catch(console.error);
