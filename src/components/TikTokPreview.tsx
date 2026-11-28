import React, { useEffect, useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';

export function extractTikTokVideoId(url: string): string | null {
  const match = url.match(/\/video\/(\d{15,22})/);
  return match ? match[1] : null;
}

export function isRealTikTokVideoUrl(url: string): boolean {
  return extractTikTokVideoId(url) !== null;
}

export const TikTokThumbnail: React.FC<{
  videoUrl: string;
  videoCode: string;
  title: string;
  coverUrl?: string;
  onClick?: () => void;
}> = ({ videoUrl, videoCode, title, coverUrl, onClick }) => {
  const realId = extractTikTokVideoId(videoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [coverUrl, videoUrl]);

  const showImage = Boolean(coverUrl) && !imgFailed;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Putar preview video ${title}`}
      className="relative w-14 h-20 rounded-xl overflow-hidden border border-slate-200/80 bg-slate-900 shrink-0 group focus-visible:ring-2 focus-visible:ring-emerald-700"
    >
      {showImage ? (
        <img
          src={coverUrl}
          alt={title}
          width={56}
          height={80}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-between py-1.5 bg-slate-900 text-white px-1">
          <span className="text-[9px] font-extrabold tabular-nums-mono tracking-tight text-emerald-300">
            {videoCode}
          </span>
          <span className="text-[8px] font-semibold text-slate-400">
            {realId ? 'TikTok' : 'Video'}
          </span>
        </div>
      )}
      <div className="absolute inset-0 bg-slate-950/20 group-hover:bg-slate-950/5 transition-colors flex items-center justify-center">
        <span className="w-6 h-6 rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow-xs">
          <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
};

export const TikTokEmbedPlayer: React.FC<{
  videoUrl: string;
  title: string;
}> = ({ videoUrl, title }) => {
  const videoId = extractTikTokVideoId(videoUrl);

  if (!videoId) {
    return (
      <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-bold text-emerald-300">
            Video TikTok Belum Terhubung ke URL Asli
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            Paste link video asli dari <span className="font-semibold">@scentplus</span> di kolom URL di bawah untuk memutar video langsung di sini.
          </p>
        </div>
        <a
          href="https://www.tiktok.com/@scentplus"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white text-slate-900 hover:bg-slate-100 rounded-lg shrink-0"
        >
          Buka @scentplus
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="bg-slate-950 rounded-2xl overflow-hidden border border-slate-200">
      <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 text-white text-[11px]">
        <span className="font-semibold text-emerald-300">Live Preview @scentplus</span>
        <a
          href={videoUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
        >
          Buka di TikTok <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
      </div>
      <div className="w-full flex justify-center bg-black">
        <iframe
          src={`https://www.tiktok.com/player/v1/${videoId}?music_info=1&description=1`}
          title={`TikTok video ${title}`}
          width={325}
          height={540}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture"
          className="w-full max-w-[325px] h-[540px] border-0"
        />
      </div>
    </div>
  );
};
