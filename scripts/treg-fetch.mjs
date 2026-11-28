import fs from 'node:fs';

const TREG_TOKEN = process.env.TREG_TOKEN || '';

async function main() {
  console.log('Fetching official @scentplus videos via treg.to (crawl4ai)...');
  const response = await fetch('https://treg.to/call/crawl4ai.tiktok.user.videos', {
    method: 'POST',
    headers: {
      'X-Treg-Token': TREG_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      account: 'scentplus',
      limit: 10,
    }),
  });

  const data = await response.json();
  const rows = data.rows || [];
  console.log(`Found ${rows.length} real videos from @scentplus!`);

  const results = rows.map((r, i) => {
    return {
      postId: r.post_id,
      videoUrl: `https://www.tiktok.com/@scentplus/video/${r.post_id}`,
      description: r.description || '',
      cover: r.cover || '',
      createdAt: r.created_at || '',
      stats: r.stats || {},
      author: r.author || {},
    };
  });

  fs.writeFileSync('scripts/scentplus-treg-videos.json', JSON.stringify(results, null, 2), 'utf8');
  console.log(JSON.stringify(results.slice(0, 5), null, 2));
}

main().catch(console.error);
