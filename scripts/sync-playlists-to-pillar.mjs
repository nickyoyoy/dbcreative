import fs from 'node:fs';
import path from 'node:path';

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

const TREG_TOKEN = process.env.TREG_TOKEN || '';
const NOCODB_URL =
  process.env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
const NOCODB_TOKEN = process.env.NOCODB_TOKEN || '';
const VIDEOS_TABLE_ID = 'mzq0zxoskr7u3i3';
const SCENTPLUS_SEC_UID =
  'MS4wLjABAAAArfriMVVJW2Rxmu9EcbNo5AxLJjDAcrkCGQNHvMQU1NAj6-SCTFN4hrCJyRJDCCeq';

const PLAYLIST_TO_PILLAR = {
  'SCENTPLUS EXPERIMENT': 'Scentplus Experiment',
  'BACA TESTI': 'Baca Testi',
  'SCENTPLUS NEWS': 'Scentplus News',
  'PRODUCT FOCUS AI': 'Product Focus AI',
  'POV CONTENT': 'POV Content',
  'SOCIAL PROVEN': 'Social Proven',
};

async function fetchPlaylists() {
  const res = await fetch(
    `https://treg.to/call/tikhub.x.tiktok-web-fetch-user-play-list?secUid=${encodeURIComponent(
      SCENTPLUS_SEC_UID
    )}&count=30`,
    { headers: { 'X-Treg-Token': TREG_TOKEN } }
  );
  if (!res.ok) throw new Error(`Playlist fetch failed: HTTP ${res.status}`);
  const json = await res.json();
  return json?.data?.playList || [];
}

async function fetchMixVideoIds(mixId) {
  const ids = [];
  let cursor = 0;
  for (let page = 0; page < 10; page++) {
    const res = await fetch(
      `https://treg.to/call/tikhub.x.tiktok-web-fetch-user-mix?mixId=${encodeURIComponent(
        mixId
      )}&cursor=${cursor}&count=30`,
      { headers: { 'X-Treg-Token': TREG_TOKEN } }
    );
    if (!res.ok) break;
    const json = await res.json();
    const items = json?.data?.itemList || json?.data?.aweme_list || [];
    for (const item of items) {
      const id = String(item.id || item.aweme_id || '');
      if (id) ids.push(id);
    }
    if (!json?.data?.hasMore || items.length === 0) break;
    cursor = Number(json?.data?.cursor ?? cursor + items.length);
  }
  return ids;
}

async function main() {
  if (!TREG_TOKEN) {
    throw new Error('TREG_TOKEN wajib diset untuk sync playlist TikTok.');
  }

  const playlists = await fetchPlaylists();
  const videoToPillar = new Map();
  const matchedPlaylists = [];

  for (const pl of playlists) {
    const rawName = String(pl.name || pl.mixName || '').trim().toUpperCase();
    const pillar = PLAYLIST_TO_PILLAR[rawName];
    if (!pillar) continue;
    const mixId = String(pl.mixId || pl.id || '');
    const ids = await fetchMixVideoIds(mixId);
    matchedPlaylists.push({ name: rawName, pillar, count: ids.length });
    for (const vid of ids) {
      videoToPillar.set(vid, pillar);
    }
  }

  console.log('Matched Pillar Playlists:', JSON.stringify(matchedPlaylists));
  console.log('Total mapped video IDs:', videoToPillar.size);

  // Strict Playlist Sync: video di luar playlist Pillar diset ke "Belum ditag"
  const jsonPath = path.resolve('public/data/scentplus-real-nov2026.json');
  const dataset = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  let jsonUpdated = 0;
  for (const v of dataset.videos) {
    const targetPillar = videoToPillar.get(String(v.id)) || 'Belum ditag';
    if (v.pillar !== targetPillar) {
      v.pillar = targetPillar;
      jsonUpdated++;
    }
  }
  if (jsonUpdated > 0) {
    fs.writeFileSync(jsonPath, JSON.stringify(dataset, null, 2) + '\n');
  }

  // Update NocoDB if token is available
  let nocoUpdated = 0;
  if (NOCODB_TOKEN) {
    try {
      const nocoRes = await fetch(
        `${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records?limit=1000`,
        { headers: { 'xc-token': NOCODB_TOKEN }, signal: AbortSignal.timeout(10000) }
      );
      if (nocoRes.ok) {
        const nocoJson = await nocoRes.json();
        const toPatch = [];
        for (const row of nocoJson.list || []) {
          const targetPillar = videoToPillar.get(String(row.video_id)) || 'Belum ditag';
          if (row.pillar !== targetPillar) {
            toPatch.push({ Id: row.Id, pillar: targetPillar });
          }
        }
        for (let i = 0; i < toPatch.length; i += 50) {
          const chunk = toPatch.slice(i, i + 50);
          const patchRes = await fetch(`${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records`, {
            method: 'PATCH',
            headers: { 'xc-token': NOCODB_TOKEN, 'Content-Type': 'application/json' },
            body: JSON.stringify(chunk),
            signal: AbortSignal.timeout(10000),
          });
          if (patchRes.ok) {
            nocoUpdated += chunk.length;
          } else {
            const errTxt = await patchRes.text().catch(() => '');
            console.error('NocoDB PATCH error:', patchRes.status, errTxt.slice(0, 200));
          }
        }
      }
    } catch (err) {
      console.warn('Peringatan: NocoDB tidak dapat dijangkau saat sync playlist:', err.message);
    }
  }

  console.log(`Done! JSON updated: ${jsonUpdated}, NocoDB updated: ${nocoUpdated}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
