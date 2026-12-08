export default async function handler(req, res) {
  const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!url || !url.includes('tiktok.com')) {
    return res.status(400).json({ error: 'Parameter url TikTok tidak valid.' });
  }

  try {
    const upstream = await fetch(
      `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!upstream.ok) {
      return res.status(502).json({ error: `Upstream ${upstream.status}` });
    }
    const json = await upstream.json();
    if (json?.code !== 0 || !json?.data?.play) {
      return res.status(404).json({ error: json?.msg || 'Stream video tidak ditemukan.' });
    }

    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).json({
      playUrl: json.data.play,
      coverUrl: json.data.cover || '',
      duration: json.data.duration || 0,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal mengambil stream video.',
    });
  }
}
