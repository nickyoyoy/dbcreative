const SUPABASE_URL = 'https://pkcjdhxwyjgldkciplvs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LWWe_L1vDv-DCAL-NeYmcQ_nz0chcUE';

const TABLES = [
  'product_catalog',
  'sku_bundle_components',
  'sku_performance',
  'target_bisnis',
  'store_sales',
  'sync_log',
  'tiktok_live',
  'db_ads',
];

async function inspectTable(table) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?select=*&limit=3`;
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Prefer: 'count=exact',
    },
  });

  const contentRange = res.headers.get('content-range');
  if (!res.ok) {
    const errText = await res.text();
    return { table, ok: false, status: res.status, error: errText.slice(0, 200) };
  }

  const rows = await res.json();
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    table,
    ok: true,
    totalRows: contentRange,
    columns,
    sample: rows.slice(0, 2),
  };
}

async function main() {
  const results = await Promise.all(TABLES.map(inspectTable));
  for (const r of results) {
    console.log('\n========================================');
    console.log(`TABLE: ${r.table}`);
    if (!r.ok) {
      console.log(`STATUS: ${r.status} | ERROR: ${r.error}`);
    } else {
      console.log(`COUNT: ${r.totalRows}`);
      console.log(`COLUMNS (${r.columns.length}): ${r.columns.join(', ')}`);
      console.log('SAMPLE:', JSON.stringify(r.sample, null, 2));
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
