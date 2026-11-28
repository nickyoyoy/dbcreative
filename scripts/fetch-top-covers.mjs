import fs from 'node:fs';

const TREG_TOKEN = process.env.TREG_TOKEN || '';

async function main() {
  // 1. Fetch latest 100 videos from @scentplus via crawl4ai ($0.0005 total)
  const res = await fetch('https://treg.to/call/crawl4ai.tiktok.user.videos', {
    method: 'POST',
    headers: {
      'X-Treg-Token': TREG_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ account: 'scentplus', limit: 100 }),
  });

  const data = await res.json();
  const rows = data.rows || [];
  console.log(`Fetched ${rows.length} recent videos via crawl4ai`);

  const coverMap = {};
  for (const r of rows) {
    if (r.post_id && r.cover) {
      coverMap[String(r.post_id)] = {
        postId: String(r.post_id),
        cover: r.cover,
        description: r.description || '',
        createdAt: r.created_at || '',
        stats: r.stats || {},
      };
    }
  }

  // 2. Find Top 20 GMV + Top 10 Views + Bottom 5 Weak videos that still lack covers
  const dataset = JSON.parse(fs.readFileSync('public/data/scentplus-real-nov2026.json', 'utf8'));
  const priorityVideos = [
    ...dataset.videos.slice(0, 20),
    ...[...dataset.videos].sort((a, b) => b.views - a.views).slice(0, 10),
  ];
  const missingIds = [...new Set(priorityVideos.map((v) => v.id))].filter((id) => !coverMap[id]);
  console.log(`Fetching ${missingIds.length} missing evergreen covers in parallel via tikhub.tiktok.video.detail...`);

  await Promise.all(
    missingIds.slice(0, 20).map(async (vid) => {
      try {
        const r = await fetch(
          `https://treg.to/call/tikhub.tiktok.video.detail?itemId=${vid}&region=ID`,
          { headers: { 'X-Treg-Token': TREG_TOKEN } }
        );
        if (!r.ok) return;
        const body = await r.json();
        const item = body?.data?.itemInfo?.itemStruct;
        const cover =
          item?.video?.cover ||
          item?.video?.originCover ||
          item?.video?.dynamicCover ||
          '';
        const stats = item?.stats || {};
        if (cover) {
          coverMap[vid] = {
            postId: vid,
            cover,
            description: item?.desc || '',
            createdAt: '',
            stats: {
              likes: Number(stats.diggCount || 0),
              comments: Number(stats.commentCount || 0),
              shares: Number(stats.shareCount || 0),
              saves: Number(stats.collectCount || 0),
              plays: Number(stats.playCount || 0),
            },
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
  const matchedInPriority = priorityVideos.filter((v) => Boolean(coverMap[v.id])).length;
  console.log(
    `DONE: Total ${Object.keys(coverMap).length} covers saved. Matched ${matchedInPriority}/${priorityVideos.length} top videos!`
  );
}

main().catch(console.error);
