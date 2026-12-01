# Hextoum

Pre-rendered bilingual (EN `/`, NL `/nl/`) marketing site for **Cloudflare Workers** (static assets + one tiny API route).
Zero runtime dependencies; `wrangler` is the only dev dependency.

## Deploy (first build works with no extra setup)

1. Push this folder to GitHub/GitLab.
2. Cloudflare dashboard → **Workers & Pages → Create → Import a repository**.
3. Build settings:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy` (default)
   - **Build variable (recommended):** `SITE_URL` = `https://your-domain.com` (no trailing slash)
4. Deploy. Then add your custom domain under **Settings → Domains & Routes**.

`SITE_URL` drives canonical links, hreflang, sitemap, Open Graph and JSON-LD. Wrong domain = wrong SEO, so set it
(or edit `site.config.json`).

## What the build does (`scripts/build.mjs`)

- Renders `/index.html` (EN) and `/nl/index.html` (NL) from `data/content.json` + `src/translations.json`:
  all copy is real HTML, no client-side rendering, no flash of empty sections.
- SEO: unique `<title>`/description per language, canonical, hreflang (`en`, `nl`, `x-default`), Open Graph + Twitter
  cards (`public/og-image.png`), rich JSON-LD (`ProfessionalService` + `Organization`, `WebSite`, `WebPage`,
  `FAQPage`, `BreadcrumbList`, service catalog with offers, founder `Person`), `sitemap.xml` with alternates +
  priority/changefreq, `robots.txt` (blocks `/api/`), `llms.txt` for AI crawlers, custom `404.html` (noindex),
  semantic headings, skip link.
- Performance/security: inline CSS, one hashed deferred JS file, non-blocking Google Fonts, immutable caching for
  `/assets/*`, CSP (inline boot script is allow-listed by hash), HSTS, nosniff, frame denial.
- Fails the build on: missing translations, broken `#anchors`, empty sections, ≠1 `<h1>`, long title/description.

## Editing content

- Text: `src/translations.json` (en/nl). Services, systems, studio steps, projects, contact details: `data/content.json`.
- Or run the local admin: `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD="long passphrase" npm run admin`
  → http://localhost:3000/admin. It edits `data/content.json`; commit + push to redeploy.
  It is local-only (binds to 127.0.0.1) and is **not** deployed.

## Contact form

`POST /api/contact` runs in `worker/index.js` (validation, honeypot, same-origin check).
Until you configure a destination it answers 503 and the browser falls back to opening the visitor's email app,
so the form is never broken. Enable one or both:

- **KV storage:** `npx wrangler kv namespace create INQUIRIES`, paste the id into `wrangler.jsonc`
  (`kv_namespaces`), redeploy. Briefs are kept 1 year. Read them with `npx wrangler kv key list --binding INQUIRIES`.
- **Webhook (Slack/Discord/n8n/Make…):** dashboard → Worker → Settings → Variables and Secrets →
  add secret `CONTACT_WEBHOOK_URL`.

Add a Cloudflare **WAF rate-limiting rule** on `/api/contact` (Security → WAF) for spam protection.

## Local development

```bash
npm install
npm run dev      # build + wrangler dev on http://localhost:8787
npm run build    # just regenerate dist/
```

## After launch

- Add the domain in **Google Search Console** and submit `https://your-domain.com/sitemap.xml`.
- Also add the site to **Bing Webmaster Tools** (optional but recommended).
- Redirect `www` → apex with a Cloudflare Redirect Rule (and keep only one version as canonical).
- Test structured data with [Rich Results Test](https://search.google.com/test/rich-results) and performance with PageSpeed Insights.
- Verify `llms.txt` is reachable at `/llms.txt`.
- Optional: add a Cloudflare WAF rate-limit rule on `/api/contact`.
