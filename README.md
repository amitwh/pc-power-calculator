# PC Power Calculator

> A global, open-source calculator for estimating the **power consumption** and **electricity cost** of a personal computer — in any local currency.

🌐 **Live:** https://pcpower.concreteinfo.net
📐 **Design spec:** [`docs/superpowers/specs/2026-09-21-pc-power-calculator-design.md`](./docs/superpowers/specs/2026-09-21-pc-power-calculator-design.md)

Pick your components, set the workload, and see how much power your PC draws and what it costs to run. Compare configurations side by side and get suggestions on power-vs-performance trade-offs.

**Status:** 🚀 **Live** at https://pcpower.concreteinfo.net (v1.3.1) — calculator, comparison, suggestions, 26 hardware guides, 2,559-part catalog, preredendered SEO pages, PDF/HTML/CSV/JSON export, performance radar, CPU power limits and an offline-capable PWA.

---

## ✨ Features

- 🧩 **Component selection** — CPU, GPU, RAM, storage, motherboard, PSU, coolers, fans, monitors, add-in cards, optical drives, UPS, peripherals and custom devices. 2,559 parts across 13 categories (2000–2026).
- ⚡ **Power calculation** — per-workload utilisation with load-dependent 80 PLUS efficiency curves, idle/active split, overclock and per-part TDP overrides, AMD PBO (standard/editable PPT, TDC, EDC) and Intel PL1/PL2 power limits, and measured smart-plug readings (manual or CSV import).
- 🌍 **Localised cost** — bundled electricity tariffs for 35 countries / 54 subdivisions (including India's slab tariffs and regional taxes), 43 currencies with a bundled FX snapshot, and a manual rate override.
- ⏱️ **Time horizon** — daily, monthly and yearly energy/cost projections from a workload schedule, plus carbon and equivalences.
- 🔄 **Compare builds** — side-by-side builds with workload-specific performance and cost, plus an overlaid six-axis performance radar (CPU, GPU, Memory, Storage, Power, Utility) scored 0–100 from each part’s published vendor specs and the scheduled use cases.
- 💡 **Suggestions** — lower-power alternatives retaining ≥90% performance, benchmark-aware per workload with a release-year estimate fallback.
- 🔌 **Power supply & UPS checks** — PSU headroom/connector advisories, UPS load margin and battery-runtime estimate.
- 📤 **Export** — PDF, self-contained HTML (re-importable), CSV and JSON.
- 🌗 **Light / dark / system theme** with persisted preference.
- 📱 **PWA, mobile-first, offline-capable** — installable to home screen, works on flaky networks; prerendered routes for SEO.

**Workloads covered:** gaming (1080p / 1440p / 4K), content creation (Blender, Premiere, Lightroom), productivity + dev (office, compile, browser), AI/ML + mining, server (home server / NAS / always-on).

---

## 🧱 Tech stack (locked)

| Layer | Choice |
|-------|--------|
| Build tool | Vite 8 |
| Framework | React 19 + TypeScript 7 |
| Styling | Tailwind CSS 4 + ConcreteInfo design tokens (Inter Variable body, JetBrains Mono numeric) |
| Routing | React Router 7 (`BrowserRouter`, prerendered paths) |
| Charts | ApexCharts 8 |
| Data tables | TanStack Table 9 |
| State | Zustand 5 |
| PWA | `vite-plugin-pwa` (Workbox) |
| Export | `@react-pdf/renderer` + standalone HTML + CSV/JSON |
| Tests | Vitest 5 + React Testing Library + `fast-check` + Playwright + `@axe-core/playwright` |
| Lint | oxlint |

**Deployment:** Coolify (ConcreteInfo) behind Cloudflare CDN. Live URL: https://pcpower.concreteinfo.net

---

## 📦 Data sources

- **Component TDPs / specs:** curated JSON bundled with the app — 2,559 parts across 13 categories (2000–2026). Source fragments live in `src/data/catalog-parts/` and merge into `src/data/components.json`. Last-updated date shown in `DataFreshness`.
- **Electricity tariffs:** bundled JSON for 35 countries / 54 subdivisions, with slab rates and regional taxes where applicable. Source and verification dates are recorded per country.
- **FX rates:** bundled snapshot in `src/data/fx_rates.json` covering 43 currencies (source and date shown on the Data freshness page).
- **Geolocation:** free public IP geolocation (`ipapi.co` / `ipwho.is` / `ip-api.com`) with a manual country + subdivision selector as fallback.
- **Manual override:** the user can always type their own rate, currency, and subdivision — their actual bill is the ground truth.

Numbers use `toLocaleString('en-IN')` formatting (`1,00,000`) and `Intl.NumberFormat` for per-currency display.

---

## 🚀 Getting started

```bash
# install dependencies
npm install

# run dev server
npm run dev

# run tests
npm test                  # vitest unit + component
npm run test:e2e          # playwright e2e (calculator + 5 routes)
npm run test:a11y         # axe-core a11y scan of all routes
npm run lighthouse        # lighthouse assertions (perf >= 0.6, a11y >= 0.95)

# build for production
npm run build

# preview production build
npm run preview
```

Open http://localhost:5173 (dev) or http://localhost:4173 (preview) in your browser.

---

### Lighthouse thresholds (local)

`npm run lighthouse` runs `lhci autorun` against a local `npm run preview` server. The assertion thresholds in `.lighthouserc.json` are tuned for that constrained environment:

| Category        | Local minScore    | Production target (design spec §9.1) | Why |
|-----------------|-------------------|---------------------------------------|-----|
| Accessibility   | **0.95**          | 0.95                                  | Strict — the axe e2e suite enforces zero violations too. |
| Performance     | **0.6**           | 0.9                                   | Headless Chrome runs under Lighthouse's "Slow 4G + 4x CPU throttling" which materially underestimates the real Cloudflare-served score. 0.6 is a smoke floor that catches regressions (oversized bundles, leaked images, blocking JS) without blocking on noise. |
| PWA             | (not asserted)    | 0.9                                   | Lighthouse's PWA category audits require HTTPS; they don't run against `http://localhost`. Verify PWA score against the deployed URL with PageSpeed Insights or `npx lighthouse https://pcpower.concreteinfo.net --only-categories=pwa`. |

If you raise the production performance target, also bump the local smoke floor in `.lighthouserc.json`.

---

## 🚢 Deployment (Coolify + Cloudflare)

The app is deployed to the **ConcreteInfo Coolify** instance (`coolify-hs`) behind **Cloudflare**, serving https://pcpower.concreteinfo.net.

The build is a prerendered static SPA — `dist/` contains per-route `index.html` files for 407 routes plus the sitemap. `BrowserRouter` serves real paths (`/compare`, `/guides/:slug`, `/cost/:country/:state`); nginx (Coolify) and the Node host (`server/hostinger.mjs`) both apply an SPA fallback to `/index.html` for unknown client routes, while the prerenderer covers known routes for crawlers. The same-origin mail API (`/api/v1/messages`) is served by `server/mail.mjs`.

### Auto-deploy on push to `main`

1. Coolify has a GitHub webhook configured on `main` for this repo.
2. On every push to `main`, Coolify pulls the commit, runs the build (`npm ci && npm run build`), and rolls the new `dist/` out to the live container. Health check (`/`) must respond 200 within the timeout or the deploy rolls back.
3. Cloudflare caches and serves the static assets at the edge. No origin pull happens for cache hits.

> There is no GitHub Actions workflow in this repo — Coolify does the build + deploy itself. Validation is local: `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run lighthouse`.

### Manual redeploy (current commit)

If a webhook is missed (e.g. you rebased after pushing, or `main` is ahead of the deployed commit):

1. In Coolify UI, open the `pc-power-calculator` application.
2. Click **Redeploy** with the current `main` tip. Coolify re-runs the build and rolls the new container.

### Verifying a deploy

```bash
# status + last deployment
curl -fsSL https://pcpower.concreteinfo.net/ | head -c 200
# lighthouse-style perf check (no install)
npx --yes lighthouse https://pcpower.concreteinfo.net --only-categories=performance,accessibility,pwa --quiet --chrome-flags="--headless"
```

### Security headers (CSP)

The strict Content-Security-Policy from design spec §9.3, plus `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`, are declared in three synced sources. The order below is **canonical-first**: the first source is authoritative, the others are intentional mirrors so a misconfigured host still ships a sane policy.

1. **`nginx/default.conf`** — the **canonical** source. Emitted by the Coolify Nginx image on every response (including SPA-fallback 404s to `/index.html`). Verifiable with `curl -fsSLI https://pcpower.concreteinfo.net/ | grep -i 'content-security-policy'`. See the header comment at `nginx/default.conf:3-7` for why `frame-ancestors 'none'` is HTTP-only (the HTML spec disallows it inside `<meta>`).
2. **`index.html` `<meta http-equiv="Content-Security-Policy">`** — an HTML fallback for hosts that don't honour a Netlify `_headers` file (e.g. when previewing `vite preview` against a raw static server). Browser-supported directives only — `frame-ancestors` is intentionally omitted; see the comment above the meta tag.
3. **`public/_headers`** — Netlify mirror, kept in lock-step with `nginx/default.conf` for anyone running the same build on Netlify or Cloudflare Pages. The same policy as (1) verbatim.

If your hosting environment honours none of the above, copy the exact `Content-Security-Policy` value from `nginx/snippets/security-headers.conf` (and the `<meta http-equiv="Content-Security-Policy">` tag in `index.html`) into the host's response-headers config, together with `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Strict-Transport-Security`. Fonts are self-hosted now, so no Google Fonts hosts are needed; the CSP does need `'wasm-unsafe-eval'` and `data:` font/connect sources for the client-side PDF renderer, and the listed AdSense/GA hosts if those build-time integrations are enabled. Do not strip hardening directives (`frame-ancestors 'none'`, `base-uri 'self'`).

If a reverse proxy sits in front of the app host (Traefik, Caddy, Nginx), apply the same three headers there instead — never on both, or the proxy will overwrite the app host's set.

---

## 📁 Project structure

```
src/
├── components/        # React components (ui/, layout/, calculator/, compare/, suggestions/, charts/, data/)
├── lib/
│   ├── calc/          # pure calculation engine (no React, no I/O)
│   ├── data/          # bundled-data accessors (components, tariffs, FX, benchmarks)
│   ├── api/           # external API clients (geolocation)
│   ├── import/        # smart-plug CSV import
│   ├── share/         # build permalinks
│   ├── seo/           # route metadata
│   └── export/        # PDF + HTML + CSV/JSON export
├── data/              # bundled JSON (components, tariffs, benchmarks, …)
├── pages/             # route components
├── store/             # Zustand store
├── hooks/
├── types/             # shared TS types
└── styles/            # ConcreteInfo design tokens
```

Full structure in the [design spec](./docs/superpowers/specs/2026-09-21-pc-power-calculator-design.md#74-project-structure).

---

## 🧭 Design

The original design (architecture, data model, calculation engine, UI, deployment, security, testing, release milestones) lives in [`docs/superpowers/specs/2026-09-21-pc-power-calculator-design.md`](./docs/superpowers/specs/2026-09-21-pc-power-calculator-design.md). Later feature specs (monetization, trust core, PDF rewrite, UI workbench) are in `docs/superpowers/specs/`.

---

## 🖥️ Hardware catalog

`src/data/components.json` holds **2,559 parts spanning 2000–2026**: desktop / mobile / workstation / server CPUs (Pentium 4 through Core Ultra, Athlon XP through Ryzen 9000 / EPYC 9005), GPUs (GeForce 2 through RTX 50, Radeon 7000 through RX 9000, Intel Arc + iGPUs), motherboards, RAM (DDR–DDR5), storage (IDE→PCIe 5.0 NVMe), PSUs (incl. pre-80 PLUS generic units), coolers, monitors (CRT→OLED), UPS, optical drives, add-in cards and peripherals.

- The catalog ships as its own code-split chunk loaded after first paint, and is precached by the service worker for offline use.
- TDPs come from vendor spec sheets; estimates are marked `"source": "estimate"` in the entry.
- To extend it, drop a JSON array file into `src/data/catalog-parts/` (see the instructions there) and run `node scripts/merge-catalog.mjs` — it validates the schema, dedupes by id and normalized `(category, brand, model)`, and rewrites `components.json`.

---

## 🤝 Contributing

Contributions are welcome — especially for:
- New countries / states / provinces in `tariffs.json`
- New components in `components.json` (or `catalog-parts/` + `merge-catalog.mjs`)
- New verified benchmarks in `benchmarks.json`
- UI translations

Open an issue to discuss ideas before sending a PR. CI runs typecheck, lint, unit/component tests, production build, Playwright e2e and accessibility checks on every push and pull request; Dependabot keeps npm and Actions dependencies current.

---

## 📄 License

MIT — see [`LICENSE`](./LICENSE). ConcreteInfo cloud licensing metadata (plans, call-home settings, env var names) is described in [`LICENSING.md`](./LICENSING.md) and [`licensing.json`](./licensing.json).

---

## 🔒 Privacy & Analytics

Google Analytics 4 (GA4) is integrated via **Consent Mode v2** with **default-deny** semantics. The app is fully functional without analytics — tracking only activates for users who explicitly click **Allow analytics** in the cookie banner.

**Tracking is OFF by default.** The `VITE_GA4_MEASUREMENT_ID` environment variable is empty at build time, so no `gtag.js` loader is injected and no GA requests are made. When the variable is set (see setup below), the consent banner appears on first visit and the user chooses:

- **Allow analytics** → `analytics_storage: granted` — page views and export-format events are sent.
- **Decline** → `analytics_storage: denied` — no GA requests fire.

### Setup

1. Create a GA4 property in [Google Analytics](https://analytics.google.com/) for `pcpower.concreteinfo.net` (Web stream).
2. Copy the `G-XXXXXXXXXX` Measurement ID.
3. In Coolify, open the `pc-power-calculator` application → **Environment Variables** → add:
   ```
   VITE_GA4_MEASUREMENT_ID=G-XXXXXXXXXX
   ```
   It must be a **build-time** variable — Vite inlines `VITE_*` values into the bundle, so a runtime-only variable never reaches the client.
4. Trigger a redeploy. Coolify rebuilds with the new env var, the consent banner appears for every visitor, and analytics requests start flowing from opted-in users only.

**Why there is no Tag Manager here (2026-11-22).** The site used to load the `GTM-MB4LMGGX` container, and that container already carried a GA4 configuration tag for `G-WCC9NEDCDH`. Loading `gtag.js` as well would have counted every page view twice, and the container fired before the user had agreed to anything — which is not what the privacy policy promises. The container was therefore removed from `index.html` and GA4 now arrives directly, behind the app's own Consent Mode v2 banner. Do not put the Tag Manager snippet back without first removing the GA4 tag from the container.

### What gets tracked

| Event            | When                                          | Params              |
|------------------|-----------------------------------------------|---------------------|
| `page_view`      | Every client-side route change                | `path` (string)     |
| `export_format`  | User clicks Export PDF, HTML, CSV or JSON     | `format`: `pdf`/`html`/`csv`/`json` |
| `consent_update` | User clicks Allow analytics or Decline        | `state`: `granted`/`denied` (for self-monitoring opt-in vs decline ratio) |

Denied users still get full export functionality and full route navigation — `export_format` and `page_view` events are simply not emitted when consent is not `granted`. There are no other tracked events.

### Privacy stance

- **`anonymize_ip: true`** — GA's IP-anonymisation is requested at config time, so the last octet of visitor IPs is stripped before they reach Google's servers.
- **Default-deny consent** — `analytics_storage` and `ad_storage` are both `denied` until the user opts in.
- **No PII** — no email addresses, no usernames, no build contents, no component selections are sent. Only aggregate event names + the public route path.
- **No cross-site tracking** — only the GA4 property for this domain is loaded; no other ad networks, no Facebook Pixel, no third-party cookies beyond GA's own.
- **No personalised advertising** — AdSense slots are consent-gated and only render when the deployment sets the ad client/slot env vars; ad requests are made non-personalised (`requestNonPersonalizedAds = 1`), and ad slots stay empty without consent.

For the upstream spec on Consent Mode v2, see [Google's Consent Mode documentation](https://developers.google.com/tag-platform/security/guides/consent).
