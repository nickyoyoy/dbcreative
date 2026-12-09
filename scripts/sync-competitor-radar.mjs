import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_RADAR_HANDLES, runCompetitorRadarScan } from '../api/competitor-radar.js';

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

async function main() {
  if (!TREG_TOKEN) {
    throw new Error('TREG_TOKEN wajib diset untuk sync Radar Kompetitor.');
  }

  const result = await runCompetitorRadarScan({
    token: TREG_TOKEN,
    handles: DEFAULT_RADAR_HANDLES,
    days: 30,
    minMultiplier: 2.0,
  });

  const outPath = path.resolve('public/data/competitor-radar.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');

  console.log(
    `Radar synced: ${result.competitors.length} competitors, ${result.anomalies.length} anomalies, ${result.errors.length} errors`
  );
  if (result.errors.length > 0) {
    console.warn('Errors:', JSON.stringify(result.errors));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
