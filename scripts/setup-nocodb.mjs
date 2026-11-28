import fs from 'node:fs';
import path from 'node:path';

const NOCODB_URL =
  process.env.NOCODB_URL || 'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io';
const BASE_ID = process.env.NOCODB_BASE_ID || 'py7mrnvfrphc9i6';
const TOKEN = process.env.NOCODB_TOKEN || '';

async function api(endpoint, options = {}) {
  const res = await fetch(`${NOCODB_URL}${endpoint}`, {
    ...options,
    headers: {
      'xc-token': TOKEN,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`NocoDB ${res.status} on ${endpoint}: ${JSON.stringify(json)}`);
  }
  return json;
}

async function ensureTable(existingList, tableName, columns) {
  const found = existingList.find((t) => t.table_name === tableName || t.title === tableName);
  if (found) {
    console.log(`Table "${tableName}" already exists (${found.id})`);
    return found.id;
  }
  console.log(`Creating table "${tableName}"...`);
  const created = await api(`/api/v2/meta/bases/${BASE_ID}/tables`, {
    method: 'POST',
    body: JSON.stringify({
      table_name: tableName,
      title: tableName,
      columns,
    }),
  });
  console.log(`Created "${tableName}" -> ${created.id}`);
  return created.id;
}

async function bulkInsertIfEmpty(tableId, tableName, rows) {
  const existing = await api(`/api/v2/tables/${tableId}/records?limit=1`);
  if ((existing?.list?.length ?? 0) > 0) {
    console.log(`Table "${tableName}" already has records, skipping seed.`);
    return;
  }

  const batchSize = 50;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    await api(`/api/v2/tables/${tableId}/records`, {
      method: 'POST',
      body: JSON.stringify(chunk),
    });
  }
  console.log(`Seeded ${rows.length} rows into "${tableName}".`);
}

async function main() {
  const dataset = JSON.parse(
    fs.readFileSync(path.resolve('public/data/scentplus-real-nov2026.json'), 'utf8')
  );

  const tablesResp = await api(`/api/v2/meta/bases/${BASE_ID}/tables`);
  const existingList = tablesResp.list || [];

  const videosTableId = await ensureTable(existingList, 'official_videos', [
    { title: 'video_id', uidt: 'SingleLineText' },
    { title: 'title', uidt: 'LongText' },
    { title: 'video_url', uidt: 'URL' },
    { title: 'cover_url', uidt: 'LongText' },
    { title: 'publish_date', uidt: 'SingleLineText' },
    { title: 'product_id', uidt: 'SingleLineText' },
    { title: 'product_name', uidt: 'SingleLineText' },
    { title: 'pillar', uidt: 'SingleLineText' },
    { title: 'hook_category', uidt: 'SingleLineText' },
    { title: 'hook_opening', uidt: 'LongText' },
    { title: 'format', uidt: 'SingleLineText' },
    { title: 'cta', uidt: 'SingleLineText' },
    { title: 'creative_angle', uidt: 'LongText' },
    { title: 'views', uidt: 'Number' },
    { title: 'interactions', uidt: 'Number' },
    { title: 'product_clicks', uidt: 'Number' },
    { title: 'paid_orders', uidt: 'Number' },
    { title: 'units_sold', uidt: 'Number' },
    { title: 'gmv', uidt: 'Number' },
    { title: 'replicated_count', uidt: 'Number' },
    { title: 'weekly_json', uidt: 'LongText' },
    { title: 'daily_json', uidt: 'LongText' },
  ]);

  const productsTableId = await ensureTable(existingList, 'product_performance', [
    { title: 'product_id', uidt: 'SingleLineText' },
    { title: 'product_name', uidt: 'SingleLineText' },
    { title: 'variant', uidt: 'LongText' },
    { title: 'code', uidt: 'SingleLineText' },
    { title: 'accent_bg', uidt: 'SingleLineText' },
    { title: 'accent_text', uidt: 'SingleLineText' },
    { title: 'units_sold', uidt: 'Number' },
    { title: 'gmv', uidt: 'Number' },
    { title: 'sales_generating_videos', uidt: 'Number' },
    { title: 'total_videos', uidt: 'Number' },
    { title: 'video_ids_json', uidt: 'LongText' },
  ]);

  const pacingTableId = await ensureTable(existingList, 'daily_pacing', [
    { title: 'date', uidt: 'SingleLineText' },
    { title: 'day_label', uidt: 'SingleLineText' },
    { title: 'daily_gmv', uidt: 'Number' },
    { title: 'cumulative_gmv', uidt: 'Number' },
    { title: 'target_pacing', uidt: 'Number' },
    { title: 'views', uidt: 'Number' },
    { title: 'orders', uidt: 'Number' },
  ]);

  const summariesTableId = await ensureTable(existingList, 'period_summaries', [
    { title: 'timeframe', uidt: 'SingleLineText' },
    { title: 'period_label', uidt: 'SingleLineText' },
    { title: 'pulled_at', uidt: 'SingleLineText' },
    { title: 'total_gmv', uidt: 'Number' },
    { title: 'total_views', uidt: 'Number' },
    { title: 'total_clicks', uidt: 'Number' },
    { title: 'total_orders', uidt: 'Number' },
    { title: 'total_units', uidt: 'Number' },
    { title: 'active_videos', uidt: 'Number' },
    { title: 'published_in_period', uidt: 'Number' },
    { title: 'sales_generating_count', uidt: 'Number' },
  ]);

  // Seed data
  await bulkInsertIfEmpty(
    videosTableId,
    'official_videos',
    dataset.videos.map((v) => ({
      video_id: v.id,
      title: v.title,
      video_url: v.videoUrl,
      cover_url: v.coverUrl || '',
      publish_date: v.publishDate,
      product_id: v.productId,
      product_name: v.productName,
      pillar: v.pillar,
      hook_category: v.hookCategory,
      hook_opening: v.hookOpening,
      format: v.format,
      cta: v.cta,
      creative_angle: v.creativeAngle,
      views: v.views,
      interactions: v.interactions,
      product_clicks: v.productClicks,
      paid_orders: v.paidOrders,
      units_sold: v.unitsSold,
      gmv: v.gmv,
      replicated_count: v.replicatedCount,
      weekly_json: v.weeklyMetrics ? JSON.stringify(v.weeklyMetrics) : '',
      daily_json: v.dailyMetrics ? JSON.stringify(v.dailyMetrics) : '',
    }))
  );

  await bulkInsertIfEmpty(
    productsTableId,
    'product_performance',
    dataset.products.map((p) => ({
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
    }))
  );

  await bulkInsertIfEmpty(
    pacingTableId,
    'daily_pacing',
    dataset.dailyPacing.map((d) => ({
      date: d.date,
      day_label: d.day,
      daily_gmv: d.dailyGmv,
      cumulative_gmv: d.cumulativeGmv,
      target_pacing: d.targetPacing,
      views: d.views,
      orders: d.orders,
    }))
  );

  await bulkInsertIfEmpty(summariesTableId, 'period_summaries', [
    {
      timeframe: 'monthly',
      period_label: '1-27 Nov 2026',
      pulled_at: dataset.meta.pulledAt,
      total_gmv: dataset.totals.monthly.totalGmv,
      total_views: dataset.totals.monthly.totalViews,
      total_clicks: dataset.totals.monthly.totalClicks,
      total_orders: dataset.totals.monthly.totalOrders,
      total_units: dataset.totals.monthly.totalUnits,
      active_videos: dataset.totals.monthly.activeVideos,
      published_in_period: dataset.totals.monthly.publishedInPeriod,
      sales_generating_count: dataset.totals.monthly.salesGeneratingCount,
    },
    {
      timeframe: 'weekly',
      period_label: '21-27 Nov 2026',
      pulled_at: dataset.meta.pulledAt,
      total_gmv: dataset.totals.weekly.totalGmv,
      total_views: dataset.totals.weekly.totalViews,
      total_clicks: dataset.totals.weekly.totalClicks,
      total_orders: dataset.totals.weekly.totalOrders,
      total_units: dataset.totals.weekly.totalUnits,
      active_videos: dataset.totals.weekly.activeVideos,
      published_in_period: dataset.totals.weekly.publishedInPeriod,
      sales_generating_count: dataset.totals.weekly.salesGeneratingCount,
    },
    {
      timeframe: 'daily',
      period_label: '27 Nov 2026',
      pulled_at: dataset.meta.pulledAt,
      total_gmv: dataset.totals.daily.totalGmv,
      total_views: dataset.totals.daily.totalViews,
      total_clicks: dataset.totals.daily.totalClicks,
      total_orders: dataset.totals.daily.totalOrders,
      total_units: dataset.totals.daily.totalUnits,
      active_videos: dataset.totals.daily.activeVideos,
      published_in_period: dataset.totals.daily.publishedInPeriod,
      sales_generating_count: dataset.totals.daily.salesGeneratingCount,
    },
  ]);

  // Write table IDs to src/config/nocodbTables.ts (non-secret IDs)
  fs.mkdirSync('src/config', { recursive: true });
  fs.writeFileSync(
    'src/config/nocodbTables.ts',
    `export const NOCODB_TABLES = {
  videos: '${videosTableId}',
  products: '${productsTableId}',
  pacing: '${pacingTableId}',
  summaries: '${summariesTableId}',
} as const;
`,
    'utf8'
  );

  console.log('ALL DONE! Table IDs saved to src/config/nocodbTables.ts');
}

main().catch((err) => {
  console.error('SETUP FAILED:', err);
  process.exit(1);
});
