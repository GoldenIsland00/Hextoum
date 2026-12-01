const crypto = require('crypto');
const db = require('../lib/db');

const tokens = new Map(); // token -> { email, exp }

function createToken(email) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  tokens.set(token, { email, exp });
  return token;
}

function peek(token) {
  if (!token || !tokens.has(token)) return null;
  const session = tokens.get(token);
  if (session.exp < Date.now()) {
    tokens.delete(token);
    return null;
  }
  return { email: session.email };
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const user = peek(token);
  if (!user) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Unauthorized' }));
    return;
  }
  req.user = user;
  next();
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function login(email, password) {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) return null;
  const okEmail = safeEqual(email, process.env.ADMIN_EMAIL);
  const okPass = safeEqual(password, process.env.ADMIN_PASSWORD);
  return okEmail && okPass ? createToken(email) : null;
}

function logout(token) {
  tokens.delete(token);
}

module.exports = { requireAuth, login, logout, createToken, peek };
