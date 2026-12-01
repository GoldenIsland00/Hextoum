// Cloudflare Worker: serves /api/* only. Everything else is static from ./dist (see wrangler.jsonc).
const MAX_BODY = 10_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);

async function handleContact(request, env, url) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // same-origin only
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'Forbidden' }, 403);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'Message too large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON' }, 400); }

  // honeypot: bots fill the hidden field. Pretend success, store nothing.
  if (clean(body.website, 200)) return json({ ok: true }, 201);

  const name = clean(body.name, 120);
  const email = clean(body.email, 200).toLowerCase();
  const message = clean(body.message, 5000);
  if (name.length < 2) return json({ error: 'Name is required' }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: 'Valid email is required' }, 400);
  if (message.length < 10) return json({ error: 'Message must be at least 10 characters' }, 400);

  const inquiry = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    name,
    email,
    company: clean(body.company, 160),
    type: clean(body.type, 80) || 'Custom software',
    budget: clean(body.budget, 80),
    lang: clean(body.lang, 8),
    message,
    country: request.cf?.country || '',
  };

  const sinks = [];
  if (env.INQUIRIES) {
    // KV, auto-deleted after one year
    sinks.push(env.INQUIRIES.put(`inq:${inquiry.createdAt}:${inquiry.id}`, JSON.stringify(inquiry), { expirationTtl: 31536000 }));
  }
  if (env.CONTACT_WEBHOOK_URL) {
    const text = `New brief from ${inquiry.name} <${inquiry.email}>\n${inquiry.company ? inquiry.company + ' · ' : ''}${inquiry.type} · ${inquiry.budget}\n\n${inquiry.message}`;
    sinks.push(
      fetch(env.CONTACT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, content: text.slice(0, 1900), inquiry }),
      }).then((r) => { if (!r.ok) throw new Error(`webhook ${r.status}`); })
    );
  }

  // Nothing configured yet: tell the browser, which then falls back to the visitor's email app.
  if (!sinks.length) return json({ error: 'Contact storage is not configured' }, 503);

  const results = await Promise.allSettled(sinks);
  if (results.every((r) => r.status === 'rejected')) {
    console.error('contact sinks failed', results.map((r) => String(r.reason)));
    return json({ error: 'Could not save your message' }, 502);
  }
  return json({ ok: true, id: inquiry.id }, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return json({ ok: true, service: 'hextoum' });
    if (url.pathname === '/api/contact') return handleContact(request, env, url);
    return json({ error: 'Not found' }, 404);
  },
};
