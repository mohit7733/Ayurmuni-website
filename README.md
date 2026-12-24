# Ayurmuni Website

React 19 + Vite single-page app for Ayurmuni (consultations, medicines, products, diet, yoga). The backend API lives at `https://ayurmuni.aimantra.info/`.

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
npm run lint
```

## Configuration

The API base URL comes from `VITE_API_BASE` (defaults to `https://ayurmuni.aimantra.info/`). In `npm run dev`, saving `.env` reloads the URL immediately (no dev-server restart); production builds still bake env at `npm run build`. The chat WebSocket uses the same host over `wss://`. To point a build at another backend, copy `.env.example` to `.env.production` and edit it before building. Online payments use Cashfree (`VITE_CASHFREE_MODE=sandbox` or `production`).

## Production build

```bash
npm ci
npm run build      # outputs dist/
npm run preview    # optional: serve dist/ on http://localhost:4173 to check it
```

Upload the **contents** of `dist/` to the server. Every real app route (for example `/profile/orders`) must fall back to `index.html`, otherwise refreshing a page returns a 404. Unknown URLs and removed product links must still answer with HTTP 404 so search engines do not index empty pages. Configs for each host are included:

| Host | What to do |
| --- | --- |
| Apache / cPanel / Hostinger | Upload `dist/*` into `public_html/`. `dist/.htaccess` (from `public/.htaccess`) already handles routing and caching. Make sure hidden files are uploaded. |
| Nginx (VPS) | Copy `dist/` to `/var/www/ayurmuni` and use `deploy/nginx.conf`. |
| Vercel | Push the repo; `vercel.json` handles routing and caching. `middleware.js` returns 404 for missing pages and removed products, and serves `/sitemap.xml` from the live catalog. |

`/sitemap.xml` lists the main public pages plus current product, medicine, and doctor URLs. Login, cart, account, and Diet are left out. `robots.txt` points search engines at `https://www.ayurmuni.com/sitemap.xml`. Static hosts use the sitemap file written into `dist/` at build time.

### Before going live

- **HTTPS is required.** Browsers only allow camera/microphone (video consultations) and geolocation on HTTPS.
- **CORS:** the browser calls the API directly, so the backend must allow your production domain as an origin (REST and the `/ws` WebSocket).
- **Cashfree:** whitelist this site's domain in the Cashfree dashboard, and set `VITE_CASHFREE_MODE` to `sandbox` or `production` so it matches the orders the backend creates. Razorpay checkout is on hold.
- After each deploy, users with an old tab open are reloaded onto the new build automatically when they navigate.
