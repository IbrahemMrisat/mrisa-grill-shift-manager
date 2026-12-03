// Cloudflare Worker: receives end-of-shift reports from the browser and writes
// them to Google Sheets. All secrets live in Cloudflare (wrangler secret put),
// never in this file or in the browser.
//
// Required secrets:
//   ALLOWED_ORIGIN               e.g. https://mrisa-grill.pages.dev
//   SPREADSHEET_ID               the ID from the spreadsheet URL
//   GOOGLE_SERVICE_ACCOUNT_JSON  full JSON key of the Google service account
// Optional secrets (defaults shown):
//   SHIFTS_TAB = Shifts      ORDERS_TAB = Orders

const enc = new TextEncoder();

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const pemToDer = (pem) => {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
};

// Prevent spreadsheet formula injection (cells starting with = + - @).
const safeCell = (v) => {
  const s = String(v ?? '');
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
};

async function googleAccessToken(env) {
  const sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const unsigned =
    b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))) +
    '.' +
    b64url(
      enc.encode(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/spreadsheets',
          aud: 'https://oauth2.googleapis.com/token',
          iat: now,
          exp: now + 3600,
        }),
      ),
    );

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned));

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error('Google auth failed');
  return (await res.json()).access_token;
}

async function appendRows(env, token, tab, rows) {
  const range = encodeURIComponent(`${tab}!A1`);
  const url =
    `https://sheets.googleapis.com/v1/spreadsheets/${env.SPREADSHEET_ID}` +
    `/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: rows }),
  });
  if (!res.ok) throw new Error(`Sheets append failed (${res.status})`);
}

const json = (data, status, headers) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/api/shift-report') {
      return json({ error: 'Not found' }, 404, cors);
    }
    if (!env.ALLOWED_ORIGIN || request.headers.get('Origin') !== env.ALLOWED_ORIGIN) {
      return json({ error: 'Origin not allowed' }, 403, cors);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON' }, 400, cors);
    }

    if (
      typeof body.shiftDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.shiftDate) ||
      !Array.isArray(body.orders) ||
      body.orders.length > 1000
    ) {
      return json({ error: 'Invalid payload' }, 400, cors);
    }

    // Recalculate the total on the server; never trust the client's sum.
    const orders = body.orders.map((o) => ({
      id: Number(o.id) || 0,
      name: safeCell(String(o.customerName || '').slice(0, 100)),
      total: Math.round((Number(o.total) || 0) * 100) / 100,
      createdAt: String(o.createdAt || '').slice(0, 40),
    }));
    const total = Math.round(orders.reduce((s, o) => s + o.total, 0) * 100) / 100;
    const notes = safeCell(String(body.notes || '').slice(0, 500));

    try {
      const token = await googleAccessToken(env);
      await appendRows(env, token, env.SHIFTS_TAB || 'Shifts', [
        [
          body.shiftDate,
          safeCell(body.startedAt),
          safeCell(body.endedAt),
          orders.length,
          total,
          notes,
          new Date().toISOString(),
        ],
      ]);
      if (orders.length) {
        await appendRows(
          env,
          token,
          env.ORDERS_TAB || 'Orders',
          orders.map((o) => [body.shiftDate, o.id, o.name, o.total, o.createdAt]),
        );
      }
      return json({ ok: true, count: orders.length, total }, 200, cors);
    } catch {
      return json({ error: 'Could not write to spreadsheet' }, 502, cors);
    }
  },
};
