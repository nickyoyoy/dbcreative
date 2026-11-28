import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PROFILE_URL = 'https://www.tiktok.com/@scentplus';

async function main() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  });

  try {
    const context = await browser.newContext({
      locale: 'id-ID',
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();

    console.log(`Opening ${PROFILE_URL} ...`);
    await page.goto(PROFILE_URL, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(4500);

    const bodyText = await page.evaluate(() => document.body?.innerText || '');
    const hasCaptcha =
      (await page.locator('[id*="captcha"], [class*="captcha"], iframe[src*="captcha"]').count()) >
        0 || /verify to continue|puzzle|slide to verify/i.test(bodyText);

    if (hasCaptcha) {
      console.error('BLOCKED_BY_CAPTCHA: TikTok menampilkan verifikasi anti-bot/CAPTCHA.');
      process.exitCode = 2;
      return;
    }

    const rawVideos = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/@scentplus/video/"]'));
      const seen = new Set();
      const results = [];
      for (const a of anchors) {
        const href = a.getAttribute('href') || '';
        const match = href.match(/\/@scentplus\/video\/(\d{15,22})/);
        if (!match) continue;
        const videoId = match[1];
        if (seen.has(videoId)) continue;
        seen.add(videoId);

        const fullUrl = href.startsWith('http') ? href : `https://www.tiktok.com${href}`;
        const img = a.querySelector('img');
        const alt = img?.getAttribute('alt') || a.getAttribute('title') || '';
        const text = (a.innerText || '').trim();
        results.push({
          videoId,
          videoUrl: fullUrl.split('?')[0],
          caption: alt || text,
          thumbnailUrl: img?.getAttribute('src') || '',
        });
        if (results.length >= 5) break;
      }
      return results;
    });

    if (rawVideos.length === 0) {
      console.error('NO_VIDEOS_FOUND: Halaman tidak memuat daftar video (kemungkinan diblokir/login gate).');
      process.exitCode = 3;
      return;
    }

    // Enrich with official TikTok oEmbed for reliable titles & thumbnails
    const enriched = [];
    for (const v of rawVideos) {
      let title = v.caption;
      let thumbnailUrl = v.thumbnailUrl;
      try {
        const r = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(v.videoUrl)}`
        );
        if (r.ok) {
          const data = await r.json();
          if (data?.title) title = data.title;
          if (data?.thumbnail_url) thumbnailUrl = data.thumbnail_url;
        }
      } catch {
        // keep DOM fallback
      }
      enriched.push({
        videoId: v.videoId,
        videoUrl: v.videoUrl,
        title: title || `Video @scentplus ${v.videoId}`,
        thumbnailUrl,
      });
    }

    const outPath = path.resolve('scripts/scentplus-latest.json');
    fs.writeFileSync(outPath, JSON.stringify(enriched, null, 2), 'utf8');
    console.log(`SUCCESS: Fetched ${enriched.length} videos`);
    console.log(JSON.stringify(enriched, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('SCRIPT_ERROR:', err.message);
  process.exit(1);
});
