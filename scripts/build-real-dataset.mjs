import fs from 'node:fs';
import path from 'node:path';

function parseCsv(content) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const headers = rows[0].map((h) => h.trim().replace(/^\uFEFF/, ''));
  return rows
    .slice(1)
    .filter((r) => r.length >= headers.length - 1 && r.some((c) => c.trim() !== ''))
    .map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = (r[idx] ?? '').trim();
      });
      return obj;
    });
}

function num(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function cleanProductShortName(rawName) {
  if (!rawName) return 'Produk Scentplus';
  const first = rawName.split('|')[0].trim();
  return first.length > 52 ? `${first.slice(0, 50)}...` : first;
}

function inferTags(title) {
  const t = (title || '').toLowerCase();

  let pillar = 'Product Focus AI';
  if (/membalas @|testi|review|komen|ulasan|repeat/.test(t)) {
    pillar = 'Baca Testi';
  } else if (/\bpov\b|cerita|date|ketemu|kantor|lift|cewek|cowok/.test(t)) {
    pillar = 'POV Content';
  } else if (/eksperimen|tes\b|uji|banding|tahan|jam|semprot|spray|cuci|hujan/.test(t)) {
    pillar = 'Scentplus Experiment';
  } else if (/promo|batch|restock|scentplus day|buruan|checkout|diskon|sale|rilis|baru/.test(t)) {
    pillar = 'Scentplus News';
  } else if (/blind|reaksi|orang|nanya|temen|ari lesmana|925|signature/.test(t)) {
    pillar = 'Social Proven';
  }

  let hookCategory = 'Product Benefit';
  if (/membalas @|testi|review|nanya|orang/.test(t)) hookCategory = 'Social Proof';
  else if (/\bpov\b/.test(t)) hookCategory = 'POV';
  else if (/buruan|abisin|promo|harga normal|stock|batch/.test(t)) hookCategory = 'Urgency';
  else if (/perbedaan|kenapa|siapa|mana|penasaran|tebak|berapa/.test(t)) hookCategory = 'Curiosity';
  else if (/masalah|pusing|bau|insecure|insecurity|solusi/.test(t)) hookCategory = 'Problem-Solution';
  else if (/confidence|pede|cinta|love|crush|nyaman|mood/.test(t)) hookCategory = 'Emotional Trigger';

  let format = 'Product Demo';
  if (/membalas @/.test(t)) format = 'Testi Compilation';
  else if (/\bpov\b|cerita/.test(t)) format = 'Storytelling';
  else if (/perbedaan|vs|banding|eksperimen|uji/.test(t)) format = 'Before-After';
  else if (/reaksi|street|nanya/.test(t)) format = 'Street Interview';
  else if (/notes|aroma|extrait|parfum/.test(t)) format = 'Talking Head';

  let cta = 'Product-Focused';
  if (/buruan|promo|harga normal|abisin|diskon/.test(t)) cta = 'Urgency / Promo';
  else if (/checkout|keranjang/.test(t)) cta = 'Keranjang Kuning Direct';
  else if (/bundle|buy 1|get /.test(t)) cta = 'Bundle Offer';
  else if (/absen|komen|menurut/.test(t)) cta = 'Soft Engagement';

  return { pillar, hookCategory, format, cta };
}

function makeCode(name) {
  const words = name
    .replace(/scentplus/gi, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'SP';
}

const ACCENTS = [
  { bg: 'bg-emerald-50', text: 'text-emerald-800' },
  { bg: 'bg-amber-50', text: 'text-amber-800' },
  { bg: 'bg-indigo-50', text: 'text-indigo-800' },
  { bg: 'bg-rose-50', text: 'text-rose-800' },
  { bg: 'bg-teal-50', text: 'text-teal-800' },
  { bg: 'bg-slate-100', text: 'text-slate-800' },
];

function main() {
  const periodCsv = fs.readFileSync('data/raw/tt_official_video_period_1-27nov.csv', 'utf8');
  const dailyCsv = fs.readFileSync('data/raw/tt_official_video_daily_1-27nov.csv', 'utf8');
  const xProdCsv = fs.readFileSync('data/raw/tt_official_video_x_product_1-27nov.csv', 'utf8');

  const periodRows = parseCsv(periodCsv);
  const dailyRows = parseCsv(dailyCsv);
  const xProdRows = parseCsv(xProdCsv);

  // Load treg covers if available
  const tregMap = new Map();
  if (fs.existsSync('scripts/scentplus-treg-videos.json')) {
    const tregList = JSON.parse(fs.readFileSync('scripts/scentplus-treg-videos.json', 'utf8'));
    for (const t of tregList) {
      tregMap.set(String(t.postId), t);
    }
  }

  // Exact daily pacing series (1-27 Nov 2026)
  const dailyByDate = new Map();
  for (const r of dailyRows) {
    const d = r.date;
    if (!d) continue;
    const prev = dailyByDate.get(d) || {
      date: d,
      gmv: 0,
      views: 0,
      clicks: 0,
      orders: 0,
      units: 0,
    };
    prev.gmv += num(r.gmv_idr);
    prev.views += num(r.views);
    prev.clicks += num(r.product_clicks_est);
    prev.orders += num(r.sku_orders);
    prev.units += num(r.units_sold);
    dailyByDate.set(d, prev);
  }

  const sortedDates = [...dailyByDate.keys()].sort();
  let cumGmv = 0;
  const dailyTarget = 300_000_000 / 30;
  const dailyPacing = sortedDates.map((d, idx) => {
    const entry = dailyByDate.get(d);
    cumGmv += entry.gmv;
    const dayNum = Number(d.slice(8, 10)) || idx + 1;
    return {
      date: d,
      day: `${dayNum} Nov`,
      dailyGmv: Math.round(entry.gmv),
      cumulativeGmv: Math.round(cumGmv),
      targetPacing: Math.round(dailyTarget * dayNum),
      views: Math.round(entry.views),
      orders: Math.round(entry.orders),
    };
  });

  // Aggregate weekly (21-27 Nov) and daily (27 Nov) from dailyRows
  function aggregateDailyRange(startDate, endDate) {
    const byVid = new Map();
    for (const r of dailyRows) {
      if (r.date < startDate || r.date > endDate) continue;
      const vid = r.video_id;
      const prev = byVid.get(vid) || {
        video_id: vid,
        video_url: r.video_url,
        video_title: r.video_title,
        publish_date: r.publish_date,
        product_id: r.product_id,
        product_name: r.product_name,
        views: 0,
        product_clicks_est: 0,
        sku_orders: 0,
        units_sold: 0,
        gmv_idr: 0,
      };
      prev.views += num(r.views);
      prev.product_clicks_est += num(r.product_clicks_est);
      prev.sku_orders += num(r.sku_orders);
      prev.units_sold += num(r.units_sold);
      prev.gmv_idr += num(r.gmv_idr);
      byVid.set(vid, prev);
    }
    return [...byVid.values()];
  }

  function buildPeriodTotals(rows, publishedPrefix) {
    const totalGmv = rows.reduce((a, r) => a + num(r.gmv_idr), 0);
    const totalViews = rows.reduce((a, r) => a + num(r.views), 0);
    const totalClicks = rows.reduce((a, r) => a + num(r.product_clicks_est), 0);
    const totalOrders = rows.reduce((a, r) => a + num(r.sku_orders), 0);
    const totalUnits = rows.reduce((a, r) => a + num(r.units_sold), 0);
    const salesGeneratingCount = rows.filter((r) => num(r.gmv_idr) > 0 || num(r.sku_orders) > 0).length;
    const publishedInPeriod = rows.filter((r) =>
      publishedPrefix ? (r.publish_date || '').startsWith(publishedPrefix) : true
    ).length;

    return {
      totalGmv: Math.round(totalGmv),
      totalViews: Math.round(totalViews),
      totalClicks: Math.round(totalClicks),
      totalOrders: Math.round(totalOrders),
      totalUnits: Math.round(totalUnits),
      activeVideos: rows.length,
      publishedInPeriod,
      salesGeneratingCount,
    };
  }

  const monthlyTotals = buildPeriodTotals(periodRows, '2026-11');
  const weeklyRows = aggregateDailyRange('2026-11-21', '2026-11-27');
  const weeklyTotals = buildPeriodTotals(weeklyRows, '2026-11-2');
  const daily27Rows = aggregateDailyRange('2026-11-27', '2026-11-27');
  const dailyTotals = buildPeriodTotals(daily27Rows, '2026-11-27');

  // Build exact Top Products from xProdRows
  const prodMap = new Map();
  for (const r of xProdRows) {
    const pid = r.product_id || 'unknown';
    const units = num(r.units_sold);
    const gmv = num(r.gmv_idr);
    const prev = prodMap.get(pid) || {
      productId: pid,
      productName: cleanProductShortName(r.product_name),
      fullName: r.product_name || 'Produk Scentplus',
      unitsSold: 0,
      gmv: 0,
      salesVideoIds: new Set(),
      allVideoIds: new Set(),
    };
    prev.unitsSold += units;
    prev.gmv += gmv;
    prev.allVideoIds.add(r.video_id);
    if (gmv > 0 || units > 0) prev.salesVideoIds.add(r.video_id);
    prodMap.set(pid, prev);
  }

  const products = [...prodMap.values()]
    .filter((p) => p.gmv > 0 || p.unitsSold > 0)
    .sort((a, b) => b.gmv - a.gmv)
    .map((p, idx) => {
      const accent = ACCENTS[idx % ACCENTS.length];
      return {
        productId: p.productId,
        productName: p.productName,
        variant: p.fullName,
        code: makeCode(p.productName),
        accentBg: accent.bg,
        accentText: accent.text,
        unitsSold: Math.round(p.unitsSold),
        gmv: Math.round(p.gmv),
        salesGeneratingVideos: p.salesVideoIds.size,
        totalVideos: p.allVideoIds.size,
        videoIds: [...p.salesVideoIds],
      };
    });

  // Select rich working set of real videos: ALL 113 sales videos + top 120 views/recent Nov videos (no duplicates)
  const selectedIds = new Set();
  for (const r of periodRows) {
    if (num(r.gmv_idr) > 0 || num(r.sku_orders) > 0) selectedIds.add(r.video_id);
  }
  const byViews = [...periodRows].sort((a, b) => num(b.views) - num(a.views));
  for (const r of byViews.slice(0, 80)) selectedIds.add(r.video_id);
  const novPublished = periodRows
    .filter((r) => (r.publish_date || '').startsWith('2026-11'))
    .sort((a, b) => (b.publish_date || '').localeCompare(a.publish_date || ''));
  for (const r of novPublished.slice(0, 80)) selectedIds.add(r.video_id);

  // Also index weekly & daily metrics per video_id for timeframe switching
  const weeklyMap = new Map(weeklyRows.map((r) => [r.video_id, r]));
  const dailyMap = new Map(daily27Rows.map((r) => [r.video_id, r]));

  const videos = periodRows
    .filter((r) => selectedIds.has(r.video_id))
    .map((r) => {
      const treg = tregMap.get(r.video_id);
      const title = r.video_title || treg?.description || `Video @scentplus ${r.video_id.slice(-6)}`;
      const publishDate = (r.publish_date || treg?.createdAt || '2026-11-01').slice(0, 10);
      const tags = inferTags(title);
      const primaryProductId = (r.product_id || '').split('|')[0].trim() || 'unmapped';
      const primaryProductName = cleanProductShortName(r.product_name);

      const tregStats = treg?.stats;
      const interactions = tregStats
        ? num(tregStats.likes) + num(tregStats.comments) + num(tregStats.saves) + num(tregStats.shares)
        : 0;

      const w = weeklyMap.get(r.video_id);
      const d = dailyMap.get(r.video_id);

      return {
        id: r.video_id,
        title,
        videoUrl: r.video_url || `https://www.tiktok.com/@scentplus/video/${r.video_id}`,
        coverUrl: treg?.cover || undefined,
        publishDate,
        productId: primaryProductId,
        productName: primaryProductName,
        pillar: tags.pillar,
        hookCategory: tags.hookCategory,
        hookOpening: title.slice(0, 110),
        format: tags.format,
        cta: tags.cta,
        creativeAngle: r.product_name
          ? `Official @scentplus video linked to ${primaryProductName}`
          : 'Official @scentplus video (auto-tagged from caption)',
        views: Math.round(num(r.views)),
        interactions: Math.round(interactions),
        productClicks: Math.round(num(r.product_clicks_est)),
        paidOrders: Math.round(num(r.sku_orders)),
        unitsSold: Math.round(num(r.units_sold)),
        gmv: Math.round(num(r.gmv_idr)),
        replicatedCount: 0,
        source: 'official_video',
        weeklyMetrics: w
          ? {
              views: Math.round(num(w.views)),
              productClicks: Math.round(num(w.product_clicks_est)),
              paidOrders: Math.round(num(w.sku_orders)),
              unitsSold: Math.round(num(w.units_sold)),
              gmv: Math.round(num(w.gmv_idr)),
            }
          : null,
        dailyMetrics: d
          ? {
              views: Math.round(num(d.views)),
              productClicks: Math.round(num(d.product_clicks_est)),
              paidOrders: Math.round(num(d.sku_orders)),
              unitsSold: Math.round(num(d.units_sold)),
              gmv: Math.round(num(d.gmv_idr)),
            }
          : null,
      };
    })
    .sort((a, b) => b.gmv - a.gmv || b.views - a.views);

  const output = {
    meta: {
      source: 'TikTok Shop Open API (shop_videos/performance, LINKED_ACCOUNTS @scentplus)',
      periodStart: '2026-11-01',
      periodEnd: '2026-11-27',
      pulledAt: '28 Nov 2026, 11:38 WIB',
      notes: [
        'Exclude Affiliate & LIVE (account_type=LINKED_ACCOUNTS, username=scentplus).',
        'product_clicks dan CVR merupakan estimasi (views × product_ctr dan sku_orders ÷ clicks_est).',
        'GMV versi API memakai atribusi langsung (biasanya lebih konservatif dibanding UI Seller Center).',
      ],
    },
    totals: {
      monthly: monthlyTotals,
      weekly: weeklyTotals,
      daily: dailyTotals,
    },
    dailyPacing,
    products,
    videos,
  };

  fs.mkdirSync('public/data', { recursive: true });
  const outPath = path.resolve('public/data/scentplus-real-nov2026.json');
  fs.writeFileSync(outPath, JSON.stringify(output), 'utf8');

  console.log('BUILT REAL DATASET:', outPath);
  console.log('Monthly totals:', monthlyTotals);
  console.log('Weekly totals (21-27 Nov):', weeklyTotals);
  console.log('Daily totals (27 Nov):', dailyTotals);
  console.log('Products with sales:', products.length);
  console.log('Detailed videos exported:', videos.length);
  console.log('File size KB:', Math.round(fs.statSync(outPath).size / 1024));
}

main();
