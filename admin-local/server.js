const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const db = require('./lib/db');
const { login, logout, peek } = require('./middleware/auth');

const PORT = process.env.PORT || 3000;
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD first, e.g.:\n  ADMIN_EMAIL=you@example.com ADMIN_PASSWORD="a long passphrase" npm run admin');
  process.exit(1);
}
const PUBLIC = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const uuid = () => crypto.randomUUID();
const SECTIONS = ['services', 'systems', 'studio', 'projects', 'testimonials'];

function send(res, status, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  const data = isObj ? JSON.stringify(body) : body;
  const h = {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : (headers['Content-Type'] || 'text/plain; charset=utf-8'),
    ...headers,
  };
  if (typeof data === 'string' || Buffer.isBuffer(data)) {
    h['Content-Length'] = Buffer.byteLength(data);
  }
  res.writeHead(status, h);
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function getToken(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

function auth(req, res) {
  const user = peek(getToken(req));
  if (!user) {
    send(res, 401, { error: 'Unauthorized' });
    return null;
  }
  return user;
}

function serveStatic(req, res, urlPath) {
  if (urlPath === '/') { res.writeHead(302, { Location: '/admin' }); return res.end(); }
  let filePath = path.join(PUBLIC, urlPath);
  if (!path.resolve(filePath).startsWith(PUBLIC)) return send(res, 403, { error: 'Forbidden' });
  if (urlPath === '/admin' || urlPath === '/admin/') {
    filePath = path.join(PUBLIC, 'admin.html');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, { error: 'Not found' });
    const ext = path.extname(filePath);
    send(res, 200, data, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  });
}

async function handleApi(req, res, pathname) {
  const method = req.method;
  if (method === 'OPTIONS') return send(res, 204, '');

  if (method === 'GET' && pathname === '/api/health') {
    return send(res, 200, { ok: true, service: 'hextoum', time: new Date().toISOString() });
  }

  if (method === 'GET' && pathname === '/api/copy') {
    return send(res, 200, db.read().copy);
  }

  const contentMatch = pathname.match(/^\/api\/content\/([a-z]+)$/);
  if (method === 'GET' && contentMatch) {
    const section = contentMatch[1];
    if (!SECTIONS.includes(section)) return send(res, 404, { error: 'Unknown section' });
    const items = (db.read()[section] || [])
      .filter((x) => x.pub !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    return send(res, 200, items);
  }

  if (method === 'POST' && pathname === '/api/login') {
    let body;
    try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    const { email, password } = body;
    if (!email || !password) return send(res, 400, { error: 'Email and password required' });
    const token = login(String(email).trim().toLowerCase(), String(password));
    if (!token) return send(res, 401, { error: 'Invalid credentials' });
    return send(res, 200, { token, email: String(email).trim().toLowerCase() });
  }

  if (method === 'POST' && pathname === '/api/logout') {
    const user = auth(req, res);
    if (!user) return;
    logout(getToken(req));
    return send(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/api/me') {
    const user = auth(req, res);
    if (!user) return;
    return send(res, 200, { email: user.email });
  }

  if (method === 'GET' && pathname === '/api/admin/overview') {
    const user = auth(req, res);
    if (!user) return;
    const store = db.read();
    const inquiries = store.inquiries || [];
    return send(res, 200, {
      totalInquiries: inquiries.length,
      newInquiries: inquiries.filter((i) => i.status === 'new').length,
      services: (store.services || []).length,
      projects: (store.projects || []).length,
      testimonials: (store.testimonials || []).length,
      systems: (store.systems || []).length,
      studio: (store.studio || []).length,
    });
  }

  if (method === 'GET' && pathname === '/api/admin/inquiries') {
    const user = auth(req, res);
    if (!user) return;
    return send(res, 200, []);
  }

  const inqId = pathname.match(/^\/api\/admin\/inquiries\/([^/]+)$/);
  if (method === 'PATCH' && inqId) {
    const user = auth(req, res);
    if (!user) return;
    let body;
    try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    const allowed = ['new', 'contacted', 'qualified', 'archived'];
    if (!allowed.includes(body.status)) return send(res, 400, { error: 'Invalid status' });
    let found = null;
    db.update((store) => {
      const item = (store.inquiries || []).find((x) => x.id === inqId[1]);
      if (item) { item.status = body.status; found = item; }
    });
    if (!found) return send(res, 404, { error: 'Not found' });
    return send(res, 200, found);
  }

  if (method === 'DELETE' && inqId) {
    const user = auth(req, res);
    if (!user) return;
    let removed = false;
    db.update((store) => {
      const before = (store.inquiries || []).length;
      store.inquiries = (store.inquiries || []).filter((x) => x.id !== inqId[1]);
      removed = store.inquiries.length < before;
    });
    if (!removed) return send(res, 404, { error: 'Not found' });
    return send(res, 200, { ok: true });
  }

  const contentAdmin = pathname.match(/^\/api\/admin\/content\/([a-z]+)$/);
  if (method === 'GET' && contentAdmin) {
    const user = auth(req, res);
    if (!user) return;
    const section = contentAdmin[1];
    if (!SECTIONS.includes(section)) return send(res, 404, { error: 'Unknown section' });
    const items = (db.read()[section] || []).sort((a, b) => (a.order || 0) - (b.order || 0));
    return send(res, 200, items);
  }

  if (method === 'POST' && contentAdmin) {
    const user = auth(req, res);
    if (!user) return;
    const section = contentAdmin[1];
    if (!SECTIONS.includes(section)) return send(res, 404, { error: 'Unknown section' });
    let body;
    try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
    const item = { ...body, id: uuid(), order: Number(body.order) || 0, pub: body.pub !== false };
    db.update((store) => {
      store[section] = store[section] || [];
      store[section].push(item);
    });
    return send(res, 201, item);
  }

  const contentItem = pathname.match(/^\/api\/admin\/content\/([a-z]+)\/([^/]+)$/);
  if (contentItem) {
    const user = auth(req, res);
    if (!user) return;
    const section = contentItem[1];
    const id = contentItem[2];
    if (!SECTIONS.includes(section)) return send(res, 404, { error: 'Unknown section' });

    if (method === 'PUT') {
      let body;
      try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
      let updated = null;
      db.update((store) => {
        const list = store[section] || [];
        const idx = list.findIndex((x) => x.id === id);
        if (idx === -1) return;
        list[idx] = { ...list[idx], ...body, id, order: Number(body.order ?? list[idx].order) || 0, pub: body.pub !== false };
        updated = list[idx];
      });
      if (!updated) return send(res, 404, { error: 'Not found' });
      return send(res, 200, updated);
    }

    if (method === 'DELETE') {
      let removed = false;
      db.update((store) => {
        const before = (store[section] || []).length;
        store[section] = (store[section] || []).filter((x) => x.id !== id);
        removed = store[section].length < before;
      });
      if (!removed) return send(res, 404, { error: 'Not found' });
      return send(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/admin/copy') {
    const user = auth(req, res);
    if (!user) return;
    if (method === 'GET') return send(res, 200, db.read().copy);
    if (method === 'PUT') {
      let body;
      try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
      db.update((store) => { store.copy = { ...store.copy, ...body }; });
      return send(res, 200, db.read().copy);
    }
  }

  send(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = u.pathname;
    if (pathname.startsWith('/api')) {
      await handleApi(req, res, pathname);
      return;
    }
    serveStatic(req, res, pathname);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Hextoum local admin (edits data/content.json): http://localhost:${PORT}/admin`);
  console.log(`Admin panel:  http://localhost:${PORT}/admin`);
});
