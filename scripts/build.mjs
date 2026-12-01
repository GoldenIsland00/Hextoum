// Static build for Cloudflare. Zero dependencies. Usage: node scripts/build.mjs
// Reads data/content.json + src/*, writes everything to dist/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(rd(p));
const out = (p, data) => {
  const f = path.join(DIST, p);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data);
};

const cfg = json('site.config.json');
const SITE = (process.env.SITE_URL || cfg.siteUrl).replace(/\/+$/, '');
const LANGS = cfg.langs;
const content = json('data/content.json');
const tr = json('src/translations.json');
const seo = json('src/seo.json');
const { I: ICONS, A: ART } = json('src/art.json');
const copy = content.copy || {};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n) => String(n + 1).padStart(2, '0');
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');
const pickLang = (o, key, lang) => (lang !== 'en' && o[`${key}_${lang}`]) || o[key] || '';
const live = (arr) => (arr || []).filter((x) => x.pub !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
const urlFor = (lang) => `${SITE}${lang === cfg.defaultLang ? '/' : `/${lang}/`}`;
const pathFor = (lang) => (lang === cfg.defaultLang ? '/' : `/${lang}/`);

// ---------- fresh dist + static files ----------
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
const PUB = path.join(ROOT, 'public');
if (fs.existsSync(PUB)) fs.cpSync(PUB, DIST, { recursive: true });

// ---------- assets ----------
const clientJs = rd('src/client.js');
const jsName = `app.${crypto.createHash('sha256').update(clientJs).digest('hex').slice(0, 10)}.js`;
out(`assets/${jsName}`, clientJs);
const css = (rd('src/styles.src.css') + '\n' + rd('src/extra.css'))
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\n\s*\n/g, '\n');

const FONTS = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Inter+Tight:wght@400;500&family=JetBrains+Mono:wght@400;500&display=swap';
const INLINE_BOOT = `document.documentElement.className+=' js';var g=document.getElementById('gf');if(g)g.media='all';`;
const BOOT_HASH = 'sha256-' + crypto.createHash('sha256').update(INLINE_BOOT).digest('base64');

// ---------- renderers ----------
function renderServices(lang) {
  return live(content.services).map((s, i) => {
    const tags = (s.tags || '').split(',').map((x) => x.trim()).filter(Boolean)
      .map((t) => `<span class="tag">${esc(t)}</span>`).join('');
    return `<article class="card"><span class="idx mono">${pad(i)}</span><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[s.icon] || ICONS.code}</svg><h3>${esc(pickLang(s, 'title', lang))}</h3><p>${esc(pickLang(s, 'summary', lang))}</p><div class="tags">${tags}</div></article>`;
  }).join('');
}
function renderStudio(lang) {
  return live(content.studio).map((t) =>
    `<article class="card"><span class="mono" style="color:var(--ci)">${esc(pickLang(t, 'phase', lang))}</span><h3>${esc(pickLang(t, 'title', lang))}</h3><p>${esc(pickLang(t, 'body', lang))}</p></article>`).join('');
}
function renderWork(lang) {
  return live(content.projects).map((w, i) => {
    const title = pickLang(w, 'title', lang);
    return `<article class="card"><div class="cover" role="img" aria-label="${esc(title)}"><pre aria-hidden="true" style="color:${i === 2 ? 'var(--vi)' : 'var(--ci)'}">${ART[i] || ART[ART.length - 1]}</pre></div><div class="mono" style="color:var(--mu);font-size:10px">${esc(pickLang(w, 'client', lang))}</div><h3>${esc(title)}</h3><div class="tags"><span class="tag">${esc(pickLang(w, 'category', lang))}</span></div><p style="margin-top:14px">${esc(pickLang(w, 'summary', lang))}</p><div class="metric"><div><div class="mono" style="font-size:10px;color:var(--mu)">${esc(w.ml || 'Stack')}</div><strong>${esc(w.mv || '')}</strong></div><a class="mono" style="color:var(--ci)" href="${esc(safeUrl(w.url))}" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div></article>`;
  }).join('');
}
function renderPipeline(lang) {
  const steps = live(content.systems);
  const label = lang === 'nl' ? 'Stap' : 'Step';
  const rail = steps.map((p, i) =>
    `<button type="button" class="node" role="tab" id="tab-${i}" aria-controls="step-${i}" aria-selected="${i === 0}" aria-label="${esc(pickLang(p, 'name', lang))}">${pad(i)}</button>`).join('');
  const panels = steps.map((p, i) =>
    `<div class="step${i === 0 ? ' on' : ''}" id="step-${i}" role="tabpanel" aria-labelledby="tab-${i}"><div class="mono" style="color:var(--vi)">${label} ${pad(i)}</div><h3>${esc(pickLang(p, 'name', lang))}</h3><p>${esc(pickLang(p, 'detail', lang))}</p><pre><code>${esc(p.code || '')}</code></pre></div>`).join('');
  return `<div class="rail" role="tablist" aria-label="${esc(lang === 'nl' ? 'Pijplijnstappen' : 'Pipeline steps')}">${rail}</div><div class="panel cham" aria-live="polite">${panels}</div>`;
}
function langSwitch(current) {
  const links = LANGS.map((l) =>
    `<a href="${pathFor(l)}" hreflang="${l}" lang="${l}"${l === current ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a>`).join('');
  return `<div class="lang-switch" role="group" aria-label="Language">${links}</div>`;
}

// data-i18n / data-i18n-html -> real text at build time
function applyI18n(html, lang) {
  const t = (k) => {
    const v = tr[lang]?.[k] ?? tr[cfg.defaultLang][k];
    if (v === undefined) throw new Error(`Missing translation: ${k} (${lang})`);
    return v;
  };
  return html.replace(
    /<(\w+)([^>]*?)\sdata-i18n(-html)?="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g,
    (_m, tag, a1, isHtml, key, a2) => `<${tag}${a1}${a2}>${isHtml ? t(key) : esc(t(key)).replace(/&quot;/g, '"')}</${tag}>`
  );
}

// ---------- JSON-LD ----------
function jsonLd(lang) {
  const s = seo[lang];
  const sameAs = [copy.gh, copy.ig && `https://instagram.com/${copy.ig}`].filter(Boolean);
  const offers = live(content.services).map((x, i) => ({
    '@type': 'Offer',
    '@id': `${SITE}/#offer-${x.id || i}`,
    itemOffered: {
      '@type': 'Service',
      name: pickLang(x, 'title', lang),
      description: pickLang(x, 'summary', lang),
      provider: { '@id': `${SITE}/#org` },
    },
  }));
  const faqs = lang === 'nl' ? [
    { q: 'Wat bouwt Hextoum precies?', a: 'Maatwerksoftware, automatiseringssystemen, adminpanels en data pipelines voor early-stage teams. Alles met vaste scope en vaste prijs.' },
    { q: 'Werken jullie remote?', a: 'Ja. Hextoum werkt volledig remote wereldwijd. Geen kantoorvereiste.' },
    { q: 'Hoe werkt de prijsstelling?', a: 'Vaste scope, vaste prijs. Geen open-ended uren. Je weet vooraf wat je krijgt en wat het kost.' },
    { q: 'Voor wie is Hextoum bedoeld?', a: 'Voor early-stage teams en founders die systemen willen die zichzelf runnen, zodat twee mensen kunnen doen wat normaal tien mensen kost.' },
    { q: 'Hoe snel kunnen jullie starten?', a: 'We hebben een beperkt aantal build slots per kwartaal. Neem contact op om beschikbaarheid te checken.' },
  ] : [
    { q: 'What exactly does Hextoum build?', a: 'Custom software, automation systems, admin panels and data pipelines for early-stage teams. Everything is fixed-scope and fixed-price.' },
    { q: 'Do you work remotely?', a: 'Yes. Hextoum works fully remote worldwide. No office requirement.' },
    { q: 'How does pricing work?', a: 'Fixed scope, fixed price. No open-ended hourly billing. You know upfront what you get and what it costs.' },
    { q: 'Who is Hextoum for?', a: 'Early-stage teams and founders who want systems that run themselves, so two people can run what normally takes ten.' },
    { q: 'How quickly can you start?', a: 'We keep a limited number of build slots open each quarter. Reach out to check current availability.' },
  ];
  const graph = [
    {
      '@type': ['ProfessionalService', 'Organization'],
      '@id': `${SITE}/#org`,
      name: s.name,
      url: `${SITE}/`,
      logo: { '@type': 'ImageObject', url: `${SITE}/apple-touch-icon.png` },
      image: `${SITE}/og-image.png`,
      description: s.description,
      email: copy.mail,
      telephone: copy.tel,
      areaServed: { '@type': 'Place', name: 'Worldwide' },
      founder: {
        '@type': 'Person',
        '@id': `${SITE}/#founder`,
        name: cfg.founder,
        jobTitle: lang === 'nl' ? 'Oprichter & Lead Engineer' : 'Founder & Lead Engineer',
        url: `${SITE}/`,
        sameAs: sameAs.filter(Boolean),
      },
      sameAs,
      knowsAbout: lang === 'nl'
        ? ['Maatwerksoftware', 'Automatisering', 'Adminpanels', 'Data pipelines', 'Python', 'Django']
        : ['Custom software', 'Automation', 'Admin panels', 'Data pipelines', 'Python', 'Django'],
      hasOfferCatalog: {
        '@type': 'OfferCatalog',
        name: lang === 'nl' ? 'Diensten' : 'Services',
        itemListElement: offers.map((o, i) => ({ '@type': 'ListItem', position: i + 1, item: o })),
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      url: `${SITE}/`,
      name: s.name,
      description: s.description,
      inLanguage: LANGS,
      publisher: { '@id': `${SITE}/#org` },
    },
    {
      '@type': 'WebPage',
      '@id': `${urlFor(lang)}#webpage`,
      url: urlFor(lang),
      name: s.title,
      description: s.description,
      inLanguage: lang,
      isPartOf: { '@id': `${SITE}/#website` },
      about: { '@id': `${SITE}/#org` },
      primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE}/og-image.png` },
    },
    {
      '@type': 'FAQPage',
      '@id': `${urlFor(lang)}#faq`,
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${urlFor(lang)}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: s.name, item: urlFor(lang) },
      ],
    },
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

// ---------- page ----------
const bodyTpl = rd('src/body.html');
const DEFAULTS = { mail: 'liam.taghizadeh@gmail.com', tel: '+9925736498', ig: 'hextroum.agancy', gh: 'https://github.com/GoldenIsland00' };

function renderPage(lang) {
  const s = seo[lang];
  let body = bodyTpl
    .replace('{{LANG_SWITCH}}', langSwitch(lang))
    .replaceAll('{{HOME}}', pathFor(lang))
    .replace('{{SERVICES}}', renderServices(lang))
    .replace('{{STUDIO}}', renderStudio(lang))
    .replace('{{WORK}}', renderWork(lang))
    .replace('{{PIPELINE}}', renderPipeline(lang));
  body = applyI18n(body, lang);
  // keep contact details in sync with data/content.json
  const swap = (from, to) => { if (to && to !== from) body = body.split(from).join(to); };
  swap(DEFAULTS.mail, copy.mail);
  swap(DEFAULTS.tel.slice(1), (copy.tel || '').replace(/\D/g, ''));
  swap(DEFAULTS.tel, copy.tel);
  swap(DEFAULTS.ig, copy.ig);
  swap(DEFAULTS.gh, copy.gh);
  swap('github.com/GoldenIsland00', (copy.gh || '').replace(/^https?:\/\//, ''));
  // form data attributes (localized messages for the client script)
  const t = (k) => esc(tr[lang][k] ?? tr.en[k]);
  body = body.replace('<form id="fm"',
    `<form id="fm" data-ok="${t('form.sent')}" data-fallback="${t('form.ok')}" data-opening="${t('form.opening')}" data-mail="${esc(copy.mail || DEFAULTS.mail)}"`);

  const alt = LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${urlFor(l)}">`).join('\n')
    + `\n<link rel="alternate" hreflang="x-default" href="${urlFor(cfg.defaultLang)}">`;
  const otherLocales = LANGS.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${seo[l].locale}">`).join('\n');
  return `<!DOCTYPE html>
<html lang="${lang}" dir="ltr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(s.title)}</title>
<meta name="description" content="${esc(s.description)}">
<link rel="canonical" href="${urlFor(lang)}">
${alt}
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<meta name="author" content="${esc(cfg.founder)}">
<meta name="theme-color" content="#0A0A0C"><meta name="color-scheme" content="dark">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(s.name)}">
<meta property="og:title" content="${esc(s.title)}"><meta property="og:description" content="${esc(s.og)}">
<meta property="og:url" content="${urlFor(lang)}"><meta property="og:locale" content="${s.locale}">
${otherLocales}
<meta property="og:image" content="${SITE}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(s.title)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(s.title)}"><meta name="twitter:description" content="${esc(s.og)}"><meta name="twitter:image" content="${SITE}/og-image.png">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link id="gf" rel="stylesheet" href="${FONTS}" media="print"><noscript><link rel="stylesheet" href="${FONTS}"></noscript>
<script>${INLINE_BOOT}</script>
<style>${css}</style>
<script type="application/ld+json">${jsonLd(lang)}</script>
</head><body>
${body}
<script src="/assets/${jsName}" defer></script>
</body></html>
`;
}

const pages = {};
for (const lang of LANGS) {
  const html = renderPage(lang);
  pages[lang] = html;
  out(lang === cfg.defaultLang ? 'index.html' : `${lang}/index.html`, html);
}

// ---------- 404 ----------
out('404.html', `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>404 — Hextoum</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0A0A0C;color:#e6e6e6;font:16px/1.6 system-ui,sans-serif;text-align:center}a{color:#D4FF00}h1{font-size:64px;margin:0}</style></head><body><main><h1>404</h1><p>This page does not exist.</p><p><a href="/">Back to Hextoum</a> · <a href="/nl/">NL</a></p></main></body></html>`);

// ---------- robots + sitemap + llms ----------
out('robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);
let lastmod = new Date().toISOString().slice(0, 10);
try { lastmod = execSync('git log -1 --format=%cI', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().slice(0, 10) || lastmod; } catch { /* no git: use today */ }
const altLinks = LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${urlFor(l)}"/>`).join('\n')
  + `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${urlFor(cfg.defaultLang)}"/>`;
out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${LANGS.map((l) => `  <url>\n    <loc>${urlFor(l)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${l === cfg.defaultLang ? '1.0' : '0.9'}</priority>\n${altLinks}\n  </url>`).join('\n')}
</urlset>
`);

// llms.txt — guidance for AI crawlers / answer engines
out('llms.txt', `# Hextoum
> Custom software, automation systems and admin panels for early-stage teams.
> Fixed-scope, fixed-price packages. Fully remote worldwide.

## Site
- Home (EN): ${SITE}/
- Home (NL): ${SITE}/nl/
- Contact: ${SITE}/#contact
- Sitemap: ${SITE}/sitemap.xml

## Services
- Custom software (web apps & internal tools)
- Automation systems (onboarding, billing, reporting, handoffs)
- Admin panels (permissions, tables, exports)
- Data pipelines (single source of truth across tools)

## Pricing model
Fixed scope, fixed price. No open-ended hourly billing.

## Contact
Email: ${copy.mail || 'liam.taghizadeh@gmail.com'}
Founder: ${cfg.founder}

## Preferred citation
Hextoum — systems that run themselves. https://hextoum.com
`);

// ---------- headers ----------
out('_headers', `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  Content-Security-Policy: default-src 'self'; script-src 'self' '${BOOT_HASH}'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/favicon.svg
  Cache-Control: public, max-age=86400
/og-image.png
  Cache-Control: public, max-age=86400
`);

// ---------- sanity checks (fail the build early) ----------
const problems = [];
for (const lang of LANGS) {
  const h = pages[lang];
  const s = seo[lang];
  if (s.title.length > 65) problems.push(`${lang}: title is ${s.title.length} chars (max ~60)`);
  if (s.description.length > 160) problems.push(`${lang}: description is ${s.description.length} chars (max 160)`);
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) problems.push(`${lang}: expected exactly one <h1>`);
  { const m = h.match(/.{0,60}(\{\{|data-i18n).{0,60}/); if (m) problems.push(`${lang}: unresolved placeholder: ${m[0]}`); }
  const ids = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of h.matchAll(/href="[^"#]*#([^"]+)"/g)) if (!ids.has(m[1])) problems.push(`${lang}: broken anchor #${m[1]}`);
  for (const k of ['sv', 'st', 'wk']) if (!new RegExp(`id="${k}"><article`).test(h)) problems.push(`${lang}: section #${k} rendered empty`);
}
if (problems.length) {
  console.error('\nBuild checks failed:\n - ' + problems.join('\n - '));
  process.exit(1);
}
const kb = (f) => (fs.statSync(path.join(DIST, f)).size / 1024).toFixed(1) + ' kB';
console.log(`Built ${LANGS.length} pages for ${SITE}`);
for (const l of LANGS) console.log(`  ${pathFor(l).padEnd(5)} ${kb(l === cfg.defaultLang ? 'index.html' : `${l}/index.html`)}`);
if (!process.env.SITE_URL && cfg.siteUrl === 'https://hextoum.com') console.log('  note: using siteUrl from site.config.json — set SITE_URL or edit it if your domain differs.');
