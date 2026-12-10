export default async function handler(req, res) {
  const nocoUrl = (
    process.env.NOCODB_URL ||
    'http://my-first-project-nocodb-084edc-103-253-245-232.sslip.io'
  ).replace(/\/$/, '');
  const nocoToken = process.env.NOCODB_TOKEN || '';

  if (!nocoToken) {
    return res.status(500).json({ error: 'NOCODB_TOKEN is not configured on Vercel.' });
  }

  const rawPath = req.query.subpath ?? req.query.path;
  const subPath = (Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '').replace(/^\/+/, '');

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) {
    if (k === 'path' || k === 'subpath') continue;
    if (Array.isArray(v)) {
      v.forEach((val) => qs.append(k, String(val)));
    } else if (v !== undefined) {
      qs.append(k, String(v));
    }
  }
  const queryString = qs.toString();
  const targetUrl = `${nocoUrl}/${subPath}${queryString ? `?${queryString}` : ''}`;

  try {
    const headers = {
      'xc-token': nocoToken,
    };
    if (req.headers['content-type']) {
      headers['Content-Type'] = req.headers['content-type'];
    }

    const fetchOptions = {
      method: req.method,
      headers,
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined) {
      fetchOptions.body =
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
    }

    const upstream = await fetch(targetUrl, fetchOptions);
    const text = await upstream.text();
    const contentType = upstream.headers.get('content-type') || 'application/json';

    res.status(upstream.status);
    res.setHeader('Content-Type', contentType);
    return res.send(text);
  } catch (err) {
    return res.status(502).json({
      error: 'Failed to reach NocoDB upstream',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
