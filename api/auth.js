import crypto from 'node:crypto';

const COOKIE_NAME = 'dbcreative_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSessionSecret(passwordHash) {
  return (
    process.env.AUTH_SESSION_SECRET ||
    crypto.createHmac('sha256', 'dbcreative-session-key').update(passwordHash).digest('hex')
  );
}

function verifyScryptPassword(password, storedHash) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, keyHex] = parts;
  if (!saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(String(password), saltHex, expected.length);
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signSession(exp, secret) {
  const payload = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionCookie(cookieHeader, secret) {
  if (!cookieHeader) return false;
  const match = cookieHeader
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE_NAME}=`));
  if (!match) return false;

  const token = match.slice(COOKIE_NAME.length + 1);
  const dot = token.indexOf('.');
  if (dot === -1) return false;

  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed?.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  const storedHash = (process.env.DASHBOARD_PASSWORD_HASH || '').trim();
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' || req.connection?.encrypted === true;

  if (req.method === 'DELETE') {
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`
    );
    return res.status(200).json({ authenticated: false });
  }

  if (!storedHash) {
    return res.status(503).json({
      authenticated: false,
      configured: false,
      error: 'DASHBOARD_PASSWORD_HASH belum diset di Vercel Environment Variables.',
    });
  }

  const secret = getSessionSecret(storedHash);

  if (req.method === 'GET') {
    const ok = verifySessionCookie(req.headers.cookie || '', secret);
    return res.status(ok ? 200 : 401).json({ authenticated: ok, configured: true });
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password || !verifyScryptPassword(password, storedHash)) {
      return res.status(401).json({
        authenticated: false,
        configured: true,
        error: 'Password salah. Silakan coba lagi.',
      });
    }

    const exp = Date.now() + SESSION_TTL_MS;
    const token = signSession(exp, secret);
    const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps ? '; Secure' : ''}`
    );
    return res.status(200).json({ authenticated: true, configured: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
