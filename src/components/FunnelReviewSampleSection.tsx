import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, ClipboardCheck } from 'lucide-react';
import { formatNumber } from '../utils/analyticsEngine';

// Sampel video untuk direview Karin. Data dibuat dari data/raw/funnel-review/sampel-tag-30-link.csv.
// Halaman ini hanya menampilkan. Tag dari Karin diisi di CSV, bukan di dashboard.

interface ReviewSampleItem {
  no: number;
  videoId: string;
  link: string;
  judul: string;
  cta: string;
  produk: string;
  views: number;
  gmv: number;
  tagOtomatis: string;
  tagKarin: string;
  catatanKarin: string;
}

interface ReviewSamplePayload {
  sumber: string;
  jumlah: number;
  items: ReviewSampleItem[];
}

const TAG_STYLE: Record<string, string> = {
  TOFU: 'bg-sky-50 text-sky-700 border-sky-200',
  MOFU: 'bg-violet-50 text-violet-700 border-violet-200',
  BOFU: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Perlu Review': 'bg-amber-50 text-amber-700 border-amber-200',
};

function TagBadge({ tag }: { tag: string }) {
  const style = TAG_STYLE[tag] ?? 'bg-zinc-100 text-zinc-600 border-zinc-200';
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${style}`}>
      {tag || 'Belum diisi'}
    </span>
  );
}

export function FunnelReviewSampleSection() {
  const [payload, setPayload] = useState<ReviewSamplePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/data/funnel-review-sample.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ReviewSamplePayload>;
      })
      .then(setPayload)
      .catch((err: Error) => setError(err.message));
  }, []);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    payload?.items.forEach((item) => {
      map[item.tagOtomatis] = (map[item.tagOtomatis] ?? 0) + 1;
    });
    return map;
  }, [payload]);

  const karinFilled = useMemo(
    () => payload?.items.filter((item) => item.tagKarin.trim() !== '').length ?? 0,
    [payload]
  );

  if (error) {
    return (
      <div className="bg-white border border-zinc-200 rounded-xl p-5 text-sm text-red-600">
        Gagal memuat sampel review ({error}).
      </div>
    );
  }

  if (!payload) {
    return <div className="bg-white border border-zinc-200 rounded-xl p-5 text-sm text-zinc-500">Memuat sampel...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs">
        <div className="flex items-start gap-3">
          <ClipboardCheck className="w-5 h-5 text-emerald-600 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-zinc-900">Sampel review tag funnel</h2>
            <p className="text-sm text-zinc-500">
              {payload.jumlah} video untuk dicek Karin. Buka link, tonton, lalu isi tag Karin di file{' '}
              <code className="text-xs bg-zinc-100 px-1 py-0.5 rounded">sampel-tag-30.csv</code>. Pilih tahap berdasarkan
              tujuan utama video, bukan angka performanya.
            </p>
            <p className="text-xs text-zinc-400">
              Tag Karin sudah terisi: {karinFilled} dari {payload.jumlah}.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {['TOFU', 'MOFU', 'BOFU', 'Perlu Review'].map((tag) => (
            <div key={tag} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5">
              <TagBadge tag={tag} />
              <span className="text-sm font-semibold text-zinc-700">{counts[tag] ?? 0}</span>
              <span className="text-xs text-zinc-400">tag otomatis</span>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl shadow-xs overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-4 py-2.5 font-semibold">No</th>
              <th className="px-4 py-2.5 font-semibold">Video</th>
              <th className="px-4 py-2.5 font-semibold text-right">Views</th>
              <th className="px-4 py-2.5 font-semibold">Tag otomatis</th>
              <th className="px-4 py-2.5 font-semibold">Link</th>
              <th className="px-4 py-2.5 font-semibold">Tag Karin</th>
              <th className="px-4 py-2.5 font-semibold">Catatan Karin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {payload.items.map((item) => (
              <tr key={item.videoId} className="align-top">
                <td className="px-4 py-3 text-zinc-500">{item.no}</td>
                <td className="px-4 py-3 max-w-md">
                  <p className="text-zinc-900 line-clamp-2">{item.judul.replace(/#\S+/g, '').trim()}</p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {item.produk} · CTA: {item.cta}
                  </p>
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-zinc-700">{formatNumber(item.views)}</td>
                <td className="px-4 py-3">
                  <TagBadge tag={item.tagOtomatis} />
                </td>
                <td className="px-4 py-3">
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Buka TikTok
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </td>
                <td className="px-4 py-3">
                  <TagBadge tag={item.tagKarin} />
                </td>
                <td className="px-4 py-3 text-zinc-500 max-w-xs">{item.catatanKarin || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
