```markdown
# Hextoum

سایت معرفی خدمات **Hextoum** — ساخت نرم‌افزار سفارشی، سیستم‌های اتوماسیون و پنل ادمین برای تیم‌های early-stage.

- دو زبانه (انگلیسی + هلندی)
- کاملاً Pre-rendered
- آماده برای Cloudflare Workers
- بهینه‌شده برای SEO و سرعت

---

## اجرا روی سیستم خودت

```bash
npm install
npm run dev
```

سایت روی این آدرس باز می‌شود:  
**http://localhost:8787**

---

## دستورات مهم

| دستور | کار |
|-------|-----|
| `npm run dev` | بیلد + اجرای محلی |
| `npm run build` | فقط بیلد |
| `npm run deploy` | بیلد + دیپلوی به کلودفلر |
| `npm run admin` | پنل ادمین محلی |

---

## پنل ادمین (محلی)

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD="پسورد-قوی" npm run admin
```

سپس برو به:  
**http://localhost:3000/admin**

---

## ساختار پروژه

```
hextoum-cf/
├── data/content.json       # محتوا
├── src/                    # قالب، ترجمه، استایل، SEO
├── scripts/build.mjs       # بیلدر سایت
├── worker/                 # API فرم تماس
├── admin-local/            # پنل ادمین محلی
└── wrangler.jsonc          # تنظیمات کلودفلر
```

---

## دیپلوی روی Cloudflare

1. پروژه را روی گیت‌هاب پوش کن
2. در کلودفلر یک Worker بساز و ریپو را وصل کن
3. Build command: `npm run build`
4. متغیر محیطی `SITE_URL` را روی دامنه واقعی‌ات تنظیم کن

---


Private — All rights reserved.
```
