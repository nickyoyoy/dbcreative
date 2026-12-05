import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DailyPacingPoint,
  EnrichedVideo,
  ExecutiveSummary,
  TimeframeFilter,
} from '../types/dashboard';
import {
  buildDailyPacingSeries,
  formatIdr,
  formatNumber,
  formatPct,
} from '../utils/analyticsEngine';

interface ExecutiveSectionProps {
  summary: ExecutiveSummary;
  videos: EnrichedVideo[];
  timeframe: TimeframeFilter;
  dailyPacing?: DailyPacingPoint[];
}

export const ExecutiveSection: React.FC<ExecutiveSectionProps> = ({
  summary,
  videos,
  timeframe,
  dailyPacing,
}) => {
  const pacingData =
    dailyPacing && dailyPacing.length > 0 ? dailyPacing : buildDailyPacingSeries(videos);
  const progressClamped = Math.min(100, Math.max(0, summary.achievementPct));

  return (
    <section aria-labelledby="exec-heading" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 id="exec-heading" className="text-xl font-bold tracking-tight text-zinc-900">
            Executive Performance
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Direct attribution TikTok Shop Open API untuk video resmi @scentplus (tanpa Affiliate dan LIVE)
          </p>
        </div>
        <div className="text-xs text-zinc-500 tabular-nums-mono">
          Target periode: <span className="font-semibold text-zinc-900">{formatIdr(summary.gmvTarget)}</span>
        </div>
      </div>

      {/* Modern High-Contrast Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Hero GMV Card */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                GMV Actual vs Target
              </span>
              <span className="px-2 py-0.5 text-[11px] font-medium bg-zinc-100 text-zinc-600 border border-zinc-200 rounded-md">
                Direct Attribution API
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-3 flex-wrap">
              <span className="text-3xl sm:text-4xl 2xl:text-5xl font-extrabold tracking-tight text-zinc-900 leading-none tabular-nums-mono whitespace-nowrap">
                {formatIdr(summary.gmvActual)}
              </span>
              <span className="text-xs font-bold text-emerald-700 tabular-nums-mono bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                {formatPct(summary.achievementPct, 1)}
              </span>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
                <span>Progres pencapaian target</span>
                <span className="tabular-nums-mono font-medium text-zinc-900">
                  Sisa {formatIdr(summary.remainingTarget)}
                </span>
              </div>
              <div
                className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(progressClamped)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="GMV target achievement"
              >
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                  style={{ width: `${progressClamped}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-100 grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-zinc-400 block text-[11px]">GMV per video aktif</span>
              <span className="font-bold text-zinc-900 tabular-nums-mono text-sm mt-0.5 block">
                {formatIdr(summary.gmvPerContent, true)}
              </span>
            </div>
            <div>
              <span className="text-zinc-400 block text-[11px]">GMV per 1.000 views</span>
              <span className="font-bold text-emerald-700 tabular-nums-mono text-sm mt-0.5 block">
                {formatIdr(summary.gmvPer1000Views, true)}
              </span>
            </div>
          </div>
        </div>

        {/* 4 Clean Stat Cards */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs flex flex-col justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Paid SKU Orders
            </span>
            <div className="my-2.5">
              <div className="text-3xl font-extrabold text-zinc-900 tabular-nums-mono tracking-tight">
                {formatNumber(summary.paidOrders)}
              </div>
              <div className="text-xs text-zinc-500 mt-1 tabular-nums-mono">
                {formatNumber(summary.unitsSold)} units terjual
              </div>
            </div>
            <div className="text-xs text-zinc-500 pt-3 border-t border-zinc-100 flex items-center justify-between">
              <span>Rata-rata per order</span>
              <span className="font-semibold text-zinc-900 tabular-nums-mono">
                {formatIdr(summary.paidOrders > 0 ? summary.gmvActual / summary.paidOrders : 0)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs flex flex-col justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Sales-Generating Rate
            </span>
            <div className="my-2.5">
              <div className="text-3xl font-extrabold text-zinc-900 tabular-nums-mono tracking-tight">
                {formatPct(summary.salesGeneratingRate, 1)}
              </div>
              <div className="text-xs text-zinc-500 mt-1 tabular-nums-mono">
                {formatNumber(summary.salesGeneratingCount)} dari{' '}
                {formatNumber(summary.activeVideosCount ?? summary.contentPublished)} video aktif
              </div>
            </div>
            <div className="text-xs text-zinc-500 pt-3 border-t border-zinc-100 flex items-center justify-between">
              <span>Video publish periode ini</span>
              <span className="font-semibold text-zinc-900 tabular-nums-mono">
                {formatNumber(summary.contentPublished)} video
              </span>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs flex flex-col justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Total Views & Clicks (est)
            </span>
            <div className="my-2.5">
              <div className="text-3xl font-extrabold text-zinc-900 tabular-nums-mono tracking-tight">
                {formatNumber(summary.totalViews, true)}
              </div>
              <div className="text-xs text-zinc-500 mt-1 tabular-nums-mono">
                {formatNumber(summary.totalProductClicks)} product clicks (est)
              </div>
            </div>
            <div className="text-xs text-zinc-500 pt-3 border-t border-zinc-100 flex items-center justify-between">
              <span>Product CTR organik</span>
              <span className="font-semibold text-zinc-900 tabular-nums-mono">
                {formatPct(summary.avgProductCtr)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs flex flex-col justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Content Published
            </span>
            <div className="my-2.5">
              <div className="text-3xl font-extrabold text-zinc-900 tabular-nums-mono tracking-tight">
                {formatNumber(summary.contentPublished)}
              </div>
              <div className="text-xs text-zinc-500 mt-1 tabular-nums-mono">
                {formatNumber(summary.activeVideosCount ?? summary.contentPublished)} video aktif (incl. evergreen)
              </div>
            </div>
            <div className="text-xs text-zinc-500 pt-3 border-t border-zinc-100 flex items-center justify-between">
              <span>Click-to-Order CVR (est)</span>
              <span className="font-semibold text-zinc-900 tabular-nums-mono">
                {formatPct(summary.avgClickToOrderCvr)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Hero Chart: Cumulative GMV Pacing */}
      {timeframe === 'monthly' && (
        <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-bold tracking-tight text-zinc-900">
                Pacing Kumulatif GMV terhadap Target Rp300jt
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Akumulasi harian 1 November–4 Desember 2026 dari seluruh video resmi @scentplus
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                GMV Aktual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-zinc-400" />
                Target Harian
              </span>
            </div>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={pacingData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="gmvFillGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 11, fill: '#71717a' }}
                  axisLine={false}
                  tickLine={false}
                  interval={3}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#71717a' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1_000_000)}jt`}
                  width={44}
                />
                <Tooltip
                  formatter={(value: number, name: string) => [
                    formatIdr(value),
                    name === 'cumulativeGmv' ? 'GMV Kumulatif' : 'Target Pacing',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e4e4e7',
                    backgroundColor: '#ffffff',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="targetPacing"
                  stroke="#a1a1aa"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  fill="none"
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeGmv"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#gmvFillGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
};
