import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { injectLiveDocumentContent } from './src/site/documentContent.js';
import { resolveDocumentStatus } from './src/site/httpStatus.js';
import { isStaticAssetPath } from './src/site/spaRoutes.js';
import {
  PRODUCTION_ORIGIN,
  buildCanonicalUrl,
  injectCanonicalIntoHtml,
  isHomeAliasPath,
} from './src/site/canonical.js';
import { buildLiveSitemapXml, isSitemapPath, sitemapHeaders } from './src/site/sitemap.js';
import {
  catalogIndexPayload,
  isCatalogSlugsPath,
  loadCatalogIndex,
} from './src/site/catalogIndex.js';
import { isContentSlugsPath, loadContentIndex } from './src/site/contentIndex.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Real index.html under /app/* so S3/CloudFront returns 200 for Play Store links. */
const PLAY_LEGAL_SPA_ROUTES = [
  '/app/privacy-policy',
  '/app/terms-conditions',
  '/app/delete-account',
  '/app/data-safety',
];

const requestOrigin = (req) => {
  const host = String(req.headers?.host || 'localhost:5173');
  const proto = String(req.headers?.['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return `${proto}://${host}`;
};

/** SEO document handling for local dev/preview: /home 301, canonical tags, real 404s. */
function spaHttpStatus(apiBase) {
  const sendHtml = (res, html, status) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    if (status === 404) res.setHeader('X-Robots-Tag', 'noindex');
    res.end(html);
  };

  const requestPath = (req) => String(req.url || '/').split('?')[0];

  const sendRedirect = (res, location, req) => {
    const raw = String(req.url || '/');
    const search = raw.includes('?') ? raw.slice(raw.indexOf('?')) : '';
    res.statusCode = 301;
    res.setHeader('Location', `${location}${search}`);
    res.end();
  };

  const sendCatalogSlugs = async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    const index = await loadCatalogIndex({ apiBase });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(method === 'HEAD' ? undefined : JSON.stringify(catalogIndexPayload(index)));
  };

  const sendContentSlugs = async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    const index = await loadContentIndex({ apiBase });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(method === 'HEAD' ? undefined : JSON.stringify(index));
  };

  const sendSitemap = async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    const xml = await buildLiveSitemapXml({
      origin: requestOrigin(req),
      apiBase,
    });
    const headers = sitemapHeaders();
    res.statusCode = 200;
    res.setHeader('Content-Type', headers['Content-Type']);
    res.setHeader('Cache-Control', headers['Cache-Control']);
    res.end(method === 'HEAD' ? undefined : xml);
  };

  const shouldSkip = (req) => {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return true;
    const pathname = requestPath(req);
    if (isSitemapPath(pathname) || isCatalogSlugsPath(pathname)) return false;
    return isStaticAssetPath(pathname);
  };

  const canonicalFor = (req) => {
    const pathname = String(req.url || '/').split('?')[0];
    return buildCanonicalUrl({ origin: requestOrigin(req), pathname });
  };

  const redirectHome = (req, res) => {
    const raw = String(req.url || '/');
    const pathname = raw.split('?')[0];
    if (!isHomeAliasPath(pathname)) return false;
    const search = raw.includes('?') ? raw.slice(raw.indexOf('?')) : '';
    res.statusCode = 301;
    res.setHeader('Location', `/${search}`);
    res.end();
    return true;
  };

  return {
    name: 'spa-http-status',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (shouldSkip(req)) {
          next();
          return;
        }
        if (isSitemapPath(requestPath(req))) {
          try {
            await sendSitemap(req, res);
          } catch {
            next();
          }
          return;
        }
        if (isCatalogSlugsPath(requestPath(req))) {
          try {
            await sendCatalogSlugs(req, res);
          } catch {
            next();
          }
          return;
        }
        if (isContentSlugsPath(requestPath(req))) {
          try {
            await sendContentSlugs(req, res);
          } catch {
            next();
          }
          return;
        }
        if (redirectHome(req, res)) return;
        try {
          const pathname = String(req.url || '/').split('?')[0];
          const resolved = await resolveDocumentStatus(pathname, { apiBase });
          if (resolved.status === 301 && resolved.location) {
            sendRedirect(res, resolved.location, req);
            return;
          }
          const raw = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
          const transformed = await server.transformIndexHtml(req.url || '/', raw);
          const withContent =
            resolved.status === 404
              ? transformed
              : await injectLiveDocumentContent(transformed, pathname, {
                  apiBase,
                  body: resolved.body,
                  variantId: resolved.variantId,
                  origin: requestOrigin(req),
                });
          const html = injectCanonicalIntoHtml(withContent, canonicalFor(req));
          sendHtml(res, html, resolved.status === 404 ? 404 : 200);
        } catch {
          next();
        }
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (shouldSkip(req)) {
          next();
          return;
        }
        if (isSitemapPath(requestPath(req))) {
          try {
            await sendSitemap(req, res);
          } catch {
            next();
          }
          return;
        }
        if (isCatalogSlugsPath(requestPath(req))) {
          try {
            await sendCatalogSlugs(req, res);
          } catch {
            next();
          }
          return;
        }
        if (isContentSlugsPath(requestPath(req))) {
          try {
            await sendContentSlugs(req, res);
          } catch {
            next();
          }
          return;
        }
        if (redirectHome(req, res)) return;
        try {
          const pathname = String(req.url || '/').split('?')[0];
          const resolved = await resolveDocumentStatus(pathname, { apiBase });
          if (resolved.status === 301 && resolved.location) {
            sendRedirect(res, resolved.location, req);
            return;
          }
          const raw = fs.readFileSync(path.resolve(__dirname, 'dist/index.html'), 'utf8');
          const withContent =
            resolved.status === 404
              ? raw
              : await injectLiveDocumentContent(raw, pathname, {
                  apiBase,
                  body: resolved.body,
                  variantId: resolved.variantId,
                  origin: requestOrigin(req),
                });
          const html = injectCanonicalIntoHtml(withContent, canonicalFor(req));
          sendHtml(res, html, resolved.status === 404 ? 404 : 200);
        } catch {
          next();
        }
      });
    },
  };
}

/** Write a sitemap file for static hosts. Vercel regenerates it on each request. */
function sitemapFile(apiBase) {
  return {
    name: 'sitemap-xml',
    apply: 'build',
    async closeBundle() {
      const xml = await buildLiveSitemapXml({
        origin: PRODUCTION_ORIGIN,
        apiBase,
      });
      fs.writeFileSync(path.resolve(__dirname, 'dist/sitemap.xml'), xml);
    },
  };
}

function spaRouteHtml(routes) {
  return {
    name: 'spa-route-html-play-legal',
    apply: 'build',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist');
      const indexPath = path.join(outDir, 'index.html');
      if (!fs.existsSync(indexPath)) return;
      const html = fs.readFileSync(indexPath);
      for (const route of routes) {
        const dir = path.join(outDir, ...route.split('/').filter(Boolean));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'index.html'), html);
      }
    },
  };
}

const DEFAULT_API_TARGET = 'https://ayurmuni.aimantra.info';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const apiTarget = String(env.VITE_API_BASE || DEFAULT_API_TARGET).replace(/\/+$/, '');

  return {
    plugins: [
      react(),
      spaHttpStatus(apiTarget),
      sitemapFile(apiTarget),
      spaRouteHtml(PLAY_LEGAL_SPA_ROUTES),
    ],
    esbuild: mode === 'production' ? { pure: ['console.log', 'console.debug', 'console.info'] } : undefined,
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
              return 'vendor-react';
            }
            if (id.includes('lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          secure: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
        '/ws': {
          target: apiTarget,
          changeOrigin: true,
          secure: true,
          ws: true,
        },
      },
    },
  };
});
