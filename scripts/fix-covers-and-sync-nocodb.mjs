import fs from 'node:fs';

const TREG_TOKEN = process.env.TREG_TOKEN || '';
const NOCODB_URL =
  process.env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
const NOCODB_TOKEN = process.env.NOCODB_TOKEN || '';
const VIDEOS_TABLE_ID = 'mzq0zxoskr7u3i3';

function pickBrowserFriendlyUrl(urlList) {
  if (!Array.isArray(urlList) || urlList.length === 0) return '';
  const jpeg = urlList.find((u) => /\.(jpeg|jpg|webp|png|image)(\?|$)/i.test(u));
  if (jpeg) return jpeg;
  const nonHeic = urlList.find((u) => !/\.heic(\?|$)/i.test(u));
  return nonHeic || '';
}

async function main() {
  const existing = JSON.parse(fs.readFileSync('scripts/scentplus-treg-videos.json', 'utf8'));
  const coverMap = {};
  for (const item of existing) {
    // Keep non-heic covers from crawl4ai
    if (item.cover && !/\.heic(\?|$)/i.test(item.cover)) {
      coverMap[item.postId] = item;
    }
  }

  const dataset = JSON.parse(fs.readFileSync('public/data/scentplus-real-nov2026.json', 'utf8'));
  const topVideos = [
    ...dataset.videos.slice(0, 20),
    ...[...dataset.videos].sort((a, b) => b.views - a.views).slice(0, 10),
  ];
  const needFetchIds = [...new Set(topVideos.map((v) => v.id))].filter(
    (id) => !coverMap[id] || !coverMap[id].stats?.likes
  );

  console.log(`Fixing .jpeg covers & real interactions for ${needFetchIds.length} top videos...`);

  await Promise.all(
    needFetchIds.slice(0, 22).map(async (vid) => {
      try {
        const res = await fetch('https://treg.to/call/treg.tiktok.video.detail', {
          method: 'POST',
          headers: {
            'X-Treg-Token': TREG_TOKEN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ video_id: vid }),
        });
        if (!res.ok) return;
        const d = await res.json();
        const vObj = d?.output?.video;
        if (!vObj) return;

        const cover =
          pickBrowserFriendlyUrl(vObj?.video?.cover?.url_list) ||
          pickBrowserFriendlyUrl(vObj?.video?.origin_cover?.url_list) ||
          pickBrowserFriendlyUrl(vObj?.video?.ai_dynamic_cover?.url_list);

        const st = vObj.statistics || vObj.stats || {};
        const likes = Number(st.digg_count ?? st.diggCount ?? 0);
        const comments = Number(st.comment_count ?? st.commentCount ?? 0);
        const shares = Number(st.share_count ?? st.shareCount ?? 0);
        const saves = Number(st.collect_count ?? st.collectCount ?? 0);

        if (cover) {
          coverMap[vid] = {
            postId: vid,
            cover,
            description: vObj.desc || coverMap[vid]?.description || '',
            createdAt: coverMap[vid]?.createdAt || '',
            stats: { likes, comments, shares, saves },
          };
        }
      } catch {
        // ignore single failure
      }
    })
  );

  fs.writeFileSync(
    'scripts/scentplus-treg-videos.json',
    JSON.stringify(Object.values(coverMap), null, 2),
    'utf8'
  );
  console.log(`Saved ${Object.keys(coverMap).length} browser-friendly covers!`);

  // Now update NocoDB records with fixed cover_url & real interactions
  const nocoRes = await fetch(
    `${NOCODB_URL}/api/v2/tables/${VIDEOS_TABLE_ID}/records?limit=500`,
    { headers: { 'xc-token': NOCODB_TOKEN } }
  );
  const nocoData = await nocoRes.json();
  const rows = nocoData.list || [];

  const patches = [];
  for (const r of rows) {
    const entry = coverMap[String(r.video_id)];
    if (!entry) continue;
    const st = entry.stats || {};
    const interactions =
      Number(st.likes || 0) +
      Number(st.comments || 0) +
      Number(st.shares || 0) +
      Number(st.saves || 0);

    if (r.cover_url !== entry.cover || (interactions > 0 && Number(r.interactions) !== interactions)) {
      patches.push({
        Id: r.Id,
        cover_url: entry.cover,
        interactions: interactions || Number(r.interactions || 0),
      });
    }
  }

  console.log(`Updating ${patches.length} records in NocoDB...`);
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
  console.log('NocoDB updated successfully!');
}

main().catch(console.error);
