// Auto-sync data performa video resmi @scentplus dari Supabase Pusat Integrasi ke NocoDB & JSON cadangan.
//
// Pakai:
//   node --env-file=.env scripts/sync-from-pusat.mjs          (dry-run, tidak menulis)
//   node --env-file=.env scripts/sync-from-pusat.mjs --apply  (tulis ke NocoDB & update JSON cadangan)
//
// Aturan aman:
//   - Hanya mengambil platform='tiktok_shop' & author_type='brand' (@scentplus resmi).
//   - Tagging manual tim (pillar, hook_category, format, cta, replicated_count, funnel_tag, funnel_source, funnel_reason)
//     serta cover_url & product_id/product_name yang sudah ada di NocoDB TIDAK ditimpa.

import fs from 'node:fs';
import path from 'node:path';

const SUPA_URL = process.env.PUSAT_SUPABASE_URL || 'https://pmulgfhxpqlsdkqhzhbh.supabase.co';
const SUPA_KEY = process.env.PUSAT_SUPABASE_SERVICE_KEY || '';
const NOCODB_URL =
  process.env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
const NOCODB_TOKEN = process.env.NOCODB_TOKEN || '';

const TABLES = {
  videos: 'mzq0zxoskr7u3i3',
  products: 'mourg861zjqj4f6',
  pacing: 'm1ilq87ljfnz2c7',
  summaries: 'mlki3henyvqbt7p',
};

const APPLY = process.argv.includes('--apply');
const PERIOD_START = process.env.SYNC_PERIOD_START || '2026-11-01';
const DATASET_PATH = path.resolve('public/data/scentplus-real-nov2026.json');
const UNTAGGED = 'Belum ditag';
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

if (!SUPA_KEY) throw new Error('PUSAT_SUPABASE_SERVICE_KEY belum diset di .env');
if (!NOCODB_TOKEN) throw new Error('NOCODB_TOKEN belum diset di .env');

function toWibDate(isoOrDate) {
  if (!isoOrDate) return '2026-11-01';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate).slice(0, 10);
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  return wib.toISOString().slice(0, 10);
}

function inferProductFromTitle(title, existingProducts) {
  const lower = (title || '').toLowerCase();
  const rules = [
    [/925|mantradhara/i, /925/i],
    [/fiore/i, /fiore/i],
    [/duo elite/i, /duo elite/i],
    [/s effect|side effect/i, /s effect/i],
    [/black catalog|\b505\b/i, /black catalog|505/i],
    [/staycation/i, /staycation/i],
    [/dominant wild/i, /dominant wild/i],
    [/dominant|pro player/i, /pro player dominant|dominant/i],
  ];
  for (const [titleRe, prodRe] of rules) {
    if (titleRe.test(lower)) {
      const match = existingProducts.find((p) => prodRe.test(p.productName) || prodRe.test(p.variant || ''));
      if (match) return { productId: match.productId, productName: match.productName };
    }
  }
  return null;
}
function formatDayLabel(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_ID[(m || 1) - 1] ?? ''}`;
}

function formatPulledAtWib() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const mon = MONTHS_ID[now.getUTCMonth()] ?? 'Des';
  const yyyy = now.getUTCFullYear();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy}, ${hh}:${mm} WIB`;
}

function addDays(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

async function fetchPusatVideoDaily() {
  const rows = [];
  const headers = { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` };
  for (let offset = 0; ; offset += 1000) {
    const url =
      `${SUPA_URL}/rest/v1/video_metrics_daily` +
      `?select=video_id,date,title,creator_username,author_type,post_time,views,likes,comments,shares,product_clicks,items_sold,sku_orders,gmv` +
      `&platform=eq.tiktok_shop&author_type=eq.brand&date=gte.${PERIOD_START}` +
      `&order=date.asc,video_id.asc&limit=1000&offset=${offset}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Supabase error ${res.status}: ${await res.text()}`);
    const chunk = await res.json();
    rows.push(...chunk);
    if (chunk.length < 1000) break;
  }
  return rows;
}

async function nocoApi(endpoint, options = {}) {
  const res = await fetch(`${NOCODB_URL}${endpoint}`, {
    ...options,
    headers: {
      'xc-token': NOCODB_TOKEN,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`NocoDB ${res.status} ${endpoint}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

async function fetchNocoAll(tableId, limit = 500) {
  const res = await nocoApi(`/api/v2/tables/${tableId}/records?limit=${limit}`);
  return res?.list || [];
}

async function main() {
  console.log(`Mengambil data video_metrics_daily (>= ${PERIOD_START}) dari Pusat Integrasi...`);
  const rows = await fetchPusatVideoDaily();
  if (rows.length === 0) throw new Error('Data video_metrics_daily kosong');

  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const periodEnd = dates[dates.length - 1];
  const weekStart = addDays(periodEnd, -6);
  const pulledAt = formatPulledAtWib();

  console.log(`Periode: ${PERIOD_START} s.d. ${periodEnd} (${dates.length} hari), ${rows.length} baris`);

  // 1. Agregasi per video (monthly, weekly, daily) & per hari (dailyPacing)
  const dailyMap = new Map();
  const videoMap = new Map();
  const perDayByVideo = new Map();
  const activeDates = { monthly: new Set(), weekly: new Set(), daily: new Set() };
  const salesDates = { monthly: new Set(), weekly: new Set(), daily: new Set() };

  for (const r of rows) {
    const vid = String(r.video_id);
    const views = Number(r.views || 0);
    const likes = Number(r.likes || 0);
    const comments = Number(r.comments || 0);
    const shares = Number(r.shares || 0);
    const interactions = likes + comments + shares;
    const clicks = Number(r.product_clicks || 0);
    const orders = Number(r.sku_orders || r.items_sold || 0);
    const units = Number(r.items_sold || r.sku_orders || 0);
    const gmv = Math.round(Number(r.gmv || 0));

    // Daily pacing
    const dp = dailyMap.get(r.date) || { date: r.date, dailyGmv: 0, views: 0, orders: 0 };
    dp.dailyGmv += gmv;
    dp.views += views;
    dp.orders += orders;
    dailyMap.set(r.date, dp);

    // Per video
    let v = videoMap.get(vid);
    if (!v) {
      v = {
        id: vid,
        title: r.title || `Video @scentplus ${vid}`,
        publishDate: toWibDate(r.post_time),
        views: 0,
        interactions: 0,
        productClicks: 0,
        paidOrders: 0,
        unitsSold: 0,
        gmv: 0,
        weekly: { views: 0, productClicks: 0, paidOrders: 0, unitsSold: 0, gmv: 0 },
        daily: { views: 0, productClicks: 0, paidOrders: 0, unitsSold: 0, gmv: 0 },
      };
      videoMap.set(vid, v);
    }
    if (r.title && v.title.startsWith('Video @scentplus')) v.title = r.title;
    v.views += views;
    v.interactions += interactions;
    v.productClicks += clicks;
    v.paidOrders += orders;
    v.unitsSold += units;
    v.gmv += gmv;

    if (views > 0 || clicks > 0 || orders > 0 || units > 0 || gmv > 0) {
      let dayRec = perDayByVideo.get(vid);
      if (!dayRec) {
        dayRec = {};
        perDayByVideo.set(vid, dayRec);
      }
      const prev = dayRec[r.date];
      if (prev) {
        prev[0] += views;
        prev[1] += clicks;
        prev[2] += orders;
        prev[3] += units;
        prev[4] += gmv;
      } else {
        dayRec[r.date] = [views, clicks, orders, units, gmv];
      }
    }

    if (views > 0 || gmv > 0) activeDates.monthly.add(vid);
    if (gmv > 0 && orders > 0) salesDates.monthly.add(vid);

    if (r.date >= weekStart) {
      v.weekly.views += views;
      v.weekly.productClicks += clicks;
      v.weekly.paidOrders += orders;
      v.weekly.unitsSold += units;
      v.weekly.gmv += gmv;
      if (views > 0 || gmv > 0) activeDates.weekly.add(vid);
      if (gmv > 0 && orders > 0) salesDates.weekly.add(vid);
    }
    if (r.date === periodEnd) {
      v.daily.views += views;
      v.daily.productClicks += clicks;
      v.daily.paidOrders += orders;
      v.daily.unitsSold += units;
      v.daily.gmv += gmv;
      if (views > 0 || gmv > 0) activeDates.daily.add(vid);
      if (gmv > 0 && orders > 0) salesDates.daily.add(vid);
    }
  }

  // Daily pacing list
  let cumGmv = 0;
  const dailyPacing = dates.map((dt) => {
    const dp = dailyMap.get(dt);
    cumGmv += dp.dailyGmv;
    const dayNum = Number(dt.slice(8, 10));
    const isNov = dt.startsWith('2026-11');
    return {
      date: dt,
      day: formatDayLabel(dt),
      dailyGmv: dp.dailyGmv,
      cumulativeGmv: cumGmv,
      targetPacing: isNov ? Math.min(300_000_000, dayNum * 10_000_000) : 300_000_000,
      views: dp.views,
      orders: dp.orders,
    };
  });

  // Period totals
  const allVideos = [...videoMap.values()];
  const sumScope = (filterFn, sliceKey) => {
    let totalGmv = 0, totalViews = 0, totalClicks = 0, totalOrders = 0, totalUnits = 0;
    for (const v of allVideos) {
      const m = sliceKey ? v[sliceKey] : v;
      totalGmv += m.gmv;
      totalViews += m.views;
      totalClicks += m.productClicks;
      totalOrders += m.paidOrders;
      totalUnits += m.unitsSold;
    }
    const publishedInPeriod = allVideos.filter(filterFn).length;
    return { totalGmv, totalViews, totalClicks, totalOrders, totalUnits, publishedInPeriod };
  };

  const mSum = sumScope((v) => v.publishDate >= PERIOD_START && v.publishDate <= periodEnd, null);
  const wSum = sumScope((v) => v.publishDate >= weekStart && v.publishDate <= periodEnd, 'weekly');
  const dSum = sumScope((v) => v.publishDate === periodEnd, 'daily');

  const totals = {
    monthly: { ...mSum, activeVideos: activeDates.monthly.size, salesGeneratingCount: salesDates.monthly.size },
    weekly: { ...wSum, activeVideos: activeDates.weekly.size, salesGeneratingCount: salesDates.weekly.size },
    daily: { ...dSum, activeVideos: activeDates.daily.size, salesGeneratingCount: salesDates.daily.size },
  };

  console.log('Totals Monthly:', totals.monthly);
  console.log('Totals Weekly :', totals.weekly);
  console.log('Totals Daily  :', totals.daily);

  // 2. Baca NocoDB & JSON cadangan untuk mempertahankan semua tag manual & cover
  let nocoAvailable = true;
  let nocoVideos = [], nocoProducts = [], nocoPacing = [], nocoSummaries = [];
  try {
    [nocoVideos, nocoProducts, nocoPacing, nocoSummaries] = await Promise.all([
      fetchNocoAll(TABLES.videos, 1000),
      fetchNocoAll(TABLES.products, 100),
      fetchNocoAll(TABLES.pacing, 100),
      fetchNocoAll(TABLES.summaries, 10),
    ]);
  } catch (err) {
    nocoAvailable = false;
    console.warn('Peringatan: NocoDB tidak dapat dijangkau, lanjut sync ke JSON cadangan:', err.message);
  }
  const fallbackJson = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const baseProducts = fallbackJson.products || [];
  const jsonById = new Map((fallbackJson.videos || []).map((v) => [String(v.id), v]));
  const nocoById = new Map(nocoVideos.map((r) => [String(r.video_id), r]));

  // Pilih video yang diindeks: semua yang sudah ada di NocoDB + semua sales-generating + semua rilisan 30 hari terakhir (atau Dec+) + top views (maks 600)
  const recentCutoff = addDays(periodEnd, -30);
  const indexedSet = new Set();
  for (const r of nocoVideos) indexedSet.add(String(r.video_id));
  for (const v of allVideos) {
    if (v.gmv > 0 || v.paidOrders > 0 || v.publishDate >= recentCutoff) {
      indexedSet.add(v.id);
    }
  }
  const byViews = [...allVideos].sort((a, b) => b.views - a.views);
  for (const v of byViews) {
    if (indexedSet.size >= 600) break;
    indexedSet.add(v.id);
  }

  const videoPatches = [];
  const videoInserts = [];
  const nextJsonVideos = [];

  for (const vid of indexedSet) {
    const agg = videoMap.get(vid);
    const existingNoco = nocoById.get(vid);
    const existingJson = jsonById.get(vid);

    if (!agg) {
      if (existingJson) nextJsonVideos.push(existingJson);
      continue;
    }

    const coverFile = path.resolve(`public/covers/${vid}.jpg`);
    const localCover = fs.existsSync(coverFile) ? `/covers/${vid}.jpg` : undefined;
    const coverUrl = existingNoco?.cover_url || existingJson?.coverUrl || localCover || '';

    const pillar = existingNoco?.pillar || existingJson?.pillar || UNTAGGED;
    const hookCategory = existingNoco?.hook_category || existingJson?.hookCategory || UNTAGGED;
    const format = existingNoco?.format || existingJson?.format || UNTAGGED;
    const cta = existingNoco?.cta || existingJson?.cta || UNTAGGED;
    const replicatedCount = Number(existingNoco?.replicated_count ?? existingJson?.replicatedCount ?? 0);
    const inferred = !existingNoco?.product_id && !existingJson?.productId
      ? inferProductFromTitle(agg.title, baseProducts)
      : null;
    const productId = existingNoco?.product_id || existingJson?.productId || inferred?.productId || '';
    const productName =
      existingNoco?.product_name && existingNoco.product_name !== 'Produk Scentplus'
        ? existingNoco.product_name
        : existingJson?.productName && existingJson.productName !== 'Produk Scentplus'
          ? existingJson.productName
          : inferred?.productName || 'Produk Scentplus';
    const hookOpening = existingNoco?.hook_opening || existingJson?.hookOpening || agg.title.slice(0, 120);
    const creativeAngle = existingNoco?.creative_angle || existingJson?.creativeAngle || `Official @scentplus video`;
    const funnelTag = existingNoco?.funnel_tag || existingJson?.funnelTag;
    const funnelSource = existingNoco?.funnel_source || existingJson?.funnelSource;
    const funnelReason = existingNoco?.funnel_reason || existingJson?.funnelReason;

    const jsonRecord = {
      id: vid,
      title: agg.title,
      videoUrl: existingNoco?.video_url || existingJson?.videoUrl || `https://www.tiktok.com/@scentplus/video/${vid}`,
      ...(coverUrl ? { coverUrl } : {}),
      publishDate: agg.publishDate,
      productId,
      productName,
      pillar,
      hookCategory,
      hookOpening,
      format,
      cta,
      creativeAngle,
      views: agg.views,
      interactions: Math.max(agg.interactions, Number(existingNoco?.interactions ?? existingJson?.interactions ?? 0)),
      productClicks: agg.productClicks,
      paidOrders: agg.paidOrders,
      unitsSold: agg.unitsSold,
      gmv: agg.gmv,
      replicatedCount,
      ...(funnelTag ? { funnelTag } : {}),
      ...(funnelSource ? { funnelSource } : {}),
      ...(funnelReason ? { funnelReason } : {}),
      source: 'official_video',
      weeklyMetrics: agg.weekly,
      dailyMetrics: agg.daily,
    };
    nextJsonVideos.push(jsonRecord);

    const nocoPayload = {
      product_id: productId,
      product_name: productName,
      views: jsonRecord.views,
      interactions: jsonRecord.interactions,
      product_clicks: jsonRecord.productClicks,
      paid_orders: jsonRecord.paidOrders,
      units_sold: jsonRecord.unitsSold,
      gmv: jsonRecord.gmv,
      weekly_json: JSON.stringify(agg.weekly),
      daily_json: JSON.stringify(agg.daily),
    };

    if (existingNoco) {
      videoPatches.push({ Id: existingNoco.Id, ...nocoPayload });
    } else {
      videoInserts.push({
        video_id: vid,
        title: jsonRecord.title,
        video_url: jsonRecord.videoUrl,
        cover_url: coverUrl,
        publish_date: jsonRecord.publishDate,
        product_id: productId,
        product_name: productName,
        pillar,
        hook_category: hookCategory,
        hook_opening: hookOpening,
        format,
        cta,
        creative_angle: creativeAngle,
        replicated_count: replicatedCount,
        ...nocoPayload,
      });
    }
  }

  nextJsonVideos.sort((a, b) => b.gmv - a.gmv || b.views - a.views);
  console.log(`Video NocoDB: ${videoPatches.length} update, ${videoInserts.length} insert baru`);

  // Hitung ulang ringkasan produk langsung dari nextJsonVideos agar cocok 100% dengan total GMV
  const prodTemplateById = new Map(baseProducts.map((p) => [p.productId, p]));
  const prodAgg = new Map();
  for (const v of nextJsonVideos) {
    const pid = v.productId || 'other-scentplus';
    const tmpl = prodTemplateById.get(pid);
    let rec = prodAgg.get(pid);
    if (!rec) {
      rec = {
        productId: pid,
        productName: tmpl?.productName || v.productName || 'Produk Scentplus Lainnya',
        variant: tmpl?.variant || v.productName || 'Varian Scentplus lainnya (belum dipetakan ke SKU)',
        code: tmpl?.code || 'SP',
        accentBg: tmpl?.accentBg || 'bg-zinc-100',
        accentText: tmpl?.accentText || 'text-zinc-700',
        unitsSold: 0,
        gmv: 0,
        salesGeneratingVideos: 0,
        totalVideos: 0,
        videoIds: [],
      };
      prodAgg.set(pid, rec);
    }
    rec.unitsSold += v.unitsSold;
    rec.gmv += v.gmv;
    rec.totalVideos += 1;
    if (v.gmv > 0 || v.paidOrders > 0) rec.salesGeneratingVideos += 1;
    rec.videoIds.push(v.id);
  }
  const nextProducts = [...prodAgg.values()].sort((a, b) => b.gmv - a.gmv);

  if (!APPLY) {
    console.log('\nDry-run selesai. Tambahkan --apply untuk menulis ke NocoDB dan JSON cadangan.');
    return;
  }

  // 3-5. Tulis ke NocoDB bila tersedia
  if (nocoAvailable) {
    try {
      for (let i = 0; i < videoPatches.length; i += 50) {
        await nocoApi(`/api/v2/tables/${TABLES.videos}/records`, {
          method: 'PATCH',
          body: JSON.stringify(videoPatches.slice(i, i + 50)),
        });
      }
      for (let i = 0; i < videoInserts.length; i += 50) {
        await nocoApi(`/api/v2/tables/${TABLES.videos}/records`, {
          method: 'POST',
          body: JSON.stringify(videoInserts.slice(i, i + 50)),
        });
      }

  // 4. Upsert daily_pacing
  const pacingByDate = new Map(nocoPacing.map((p) => [String(p.date), p]));
  const pacingPatches = [];
  const pacingInserts = [];
  for (const p of dailyPacing) {
    const existing = pacingByDate.get(p.date);
    const row = {
      date: p.date,
      day_label: p.day,
      daily_gmv: p.dailyGmv,
      cumulative_gmv: p.cumulativeGmv,
      target_pacing: p.targetPacing,
      views: p.views,
      orders: p.orders,
    };
    if (existing) pacingPatches.push({ Id: existing.Id, ...row });
    else pacingInserts.push(row);
  }
  if (pacingPatches.length) {
    await nocoApi(`/api/v2/tables/${TABLES.pacing}/records`, {
      method: 'PATCH',
      body: JSON.stringify(pacingPatches),
    });
  }
  if (pacingInserts.length) {
    await nocoApi(`/api/v2/tables/${TABLES.pacing}/records`, {
      method: 'POST',
      body: JSON.stringify(pacingInserts),
    });
  }

  // 5. Upsert period_summaries
  const sumByTf = new Map(nocoSummaries.map((s) => [String(s.timeframe), s]));
  const summaryPatches = [];
  const summaryInserts = [];
  for (const tf of ['monthly', 'weekly', 'daily']) {
    const t = totals[tf];
    const existing = sumByTf.get(tf);
    const row = {
      timeframe: tf,
      period_label:
        tf === 'monthly'
          ? `${PERIOD_START} s.d. ${periodEnd}`
          : tf === 'weekly'
            ? `${weekStart} s.d. ${periodEnd}`
            : periodEnd,
      pulled_at: pulledAt,
      total_gmv: t.totalGmv,
      total_views: t.totalViews,
      total_clicks: t.totalClicks,
      total_orders: t.totalOrders,
      total_units: t.totalUnits,
      active_videos: t.activeVideos,
      published_in_period: t.publishedInPeriod,
      sales_generating_count: t.salesGeneratingCount,
    };
    if (existing) summaryPatches.push({ Id: existing.Id, ...row });
    else summaryInserts.push(row);
  }
  if (summaryPatches.length) {
    await nocoApi(`/api/v2/tables/${TABLES.summaries}/records`, {
      method: 'PATCH',
      body: JSON.stringify(summaryPatches),
    });
  }
  if (summaryInserts.length) {
    await nocoApi(`/api/v2/tables/${TABLES.summaries}/records`, {
      method: 'POST',
      body: JSON.stringify(summaryInserts),
    });
  }

  // 5b. Upsert product_performance
  const prodByNocoId = new Map(nocoProducts.map((p) => [String(p.product_id), p]));
  const prodPatches = [];
  const prodInserts = [];
  for (const p of nextProducts) {
    const existing = prodByNocoId.get(p.productId);
    const row = {
      product_id: p.productId,
      product_name: p.productName,
      variant: p.variant,
      code: p.code,
      accent_bg: p.accentBg,
      accent_text: p.accentText,
      units_sold: p.unitsSold,
      gmv: p.gmv,
      sales_generating_videos: p.salesGeneratingVideos,
      total_videos: p.totalVideos,
      video_ids_json: JSON.stringify(p.videoIds),
    };
    if (existing) prodPatches.push({ Id: existing.Id, ...row });
    else prodInserts.push(row);
  }
  if (prodPatches.length) {
    await nocoApi(`/api/v2/tables/${TABLES.products}/records`, {
      method: 'PATCH',
      body: JSON.stringify(prodPatches),
    });
  }
  if (prodInserts.length) {
    await nocoApi(`/api/v2/tables/${TABLES.products}/records`, {
      method: 'POST',
      body: JSON.stringify(prodInserts),
    });
  }
    } catch (err) {
      console.warn('Peringatan: Gagal menulis ke NocoDB, JSON cadangan tetap diperbarui:', err.message);
    }
  }

  // 6. Update JSON cadangan
  const updatedJson = {
    meta: {
      source: 'Pusat Integrasi (Supabase video_metrics_daily) • TikTok Shop @scentplus',
      periodStart: PERIOD_START,
      periodEnd,
      pulledAt,
      notes: fallbackJson.meta?.notes || [],
    },
    totals,
    dailyPacing,
    products: nextProducts,
    videos: nextJsonVideos,
  };
  fs.writeFileSync(DATASET_PATH, JSON.stringify(updatedJson, null, 2), 'utf8');

  const compactDaily = {};
  for (const vid of indexedSet) {
    const rec = perDayByVideo.get(vid);
    if (rec) compactDaily[vid] = rec;
  }
  const dailyOutPath = path.resolve('public/data/video-daily.json');
  fs.writeFileSync(dailyOutPath, JSON.stringify(compactDaily), 'utf8');
  console.log(`Selesai! NocoDB, ${DATASET_PATH}, & ${dailyOutPath} diperbarui sampai ${periodEnd}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
