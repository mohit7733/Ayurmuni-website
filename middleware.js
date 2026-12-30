import {
  buildCanonicalUrl,
  injectCanonicalIntoHtml,
  isHomeAliasPath,
} from './src/site/canonical.js';
import { injectLiveDocumentContent } from './src/site/documentContent.js';
import { NOT_FOUND_HTML, resolveDocumentStatus } from './src/site/httpStatus.js';
import { buildLiveSitemapXml, isSitemapPath, sitemapHeaders } from './src/site/sitemap.js';
import {
  catalogIndexPayload,
  isCatalogSlugsPath,
  loadCatalogIndex,
} from './src/site/catalogIndex.js';
import { isContentSlugsPath, loadContentIndex } from './src/site/contentIndex.js';

export const config = {
  matcher: ['/sitemap.xml', '/catalog-slugs', '/((?!assets/|images/|fonts/|videos/|.*\\..*).*)'],
};

const spaHeaders = (source, status) => {
  const headers = new Headers(source);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'no-cache');
  if (status === 404) headers.set('x-robots-tag', 'noindex');
  headers.delete('content-encoding');
  headers.delete('content-length');
  return headers;
};

async function spaResponse(request, status, resolved = {}) {
  const url = new URL(request.url);
  const canonical = buildCanonicalUrl({ origin: url.origin, pathname: url.pathname });
  try {
    const index = await fetch(new URL('/index.html', request.url), {
      headers: { accept: 'text/html' },
    });
    if (index.ok) {
      let html = await index.text();
      if (status !== 404) {
        html = await injectLiveDocumentContent(html, url.pathname, {
          apiBase: process.env.VITE_API_BASE || process.env.API_BASE,
          body: resolved.body,
          variantId: resolved.variantId,
          origin: url.origin,
        });
      }
      html = injectCanonicalIntoHtml(html, canonical);
      return new Response(html, {
        status,
        headers: spaHeaders(index.headers, status),
      });
    }
  } catch {
    // Fall through to the static 404 document.
  }
  return new Response(injectCanonicalIntoHtml(NOT_FOUND_HTML, canonical), {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      ...(status === 404 ? { 'x-robots-tag': 'noindex' } : {}),
    },
  });
}

export default async function middleware(request) {
  const method = String(request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return;

  const url = new URL(request.url);
  if (isSitemapPath(url.pathname)) {
    const xml = await buildLiveSitemapXml({
      origin: url.origin,
      apiBase: process.env.VITE_API_BASE || process.env.API_BASE,
    });
    return new Response(method === 'HEAD' ? null : xml, {
      status: 200,
      headers: sitemapHeaders(),
    });
  }
  if (isCatalogSlugsPath(url.pathname)) {
    const index = await loadCatalogIndex({
      apiBase: process.env.VITE_API_BASE || process.env.API_BASE,
    });
    return new Response(method === 'HEAD' ? null : JSON.stringify(catalogIndexPayload(index)), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-cache',
      },
    });
  }
  if (isContentSlugsPath(url.pathname)) {
    const index = await loadContentIndex({
      apiBase: process.env.VITE_API_BASE || process.env.API_BASE,
    });
    return new Response(method === 'HEAD' ? null : JSON.stringify(index), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-cache',
      },
    });
  }
  if (isHomeAliasPath(url.pathname)) {
    const destination = new URL('/', url);
    destination.search = url.search;
    return Response.redirect(destination, 301);
  }

  const resolved = await resolveDocumentStatus(url.pathname, {
    apiBase: process.env.VITE_API_BASE || process.env.API_BASE,
  });
  if (resolved.status === 301 && resolved.location) {
    const destination = new URL(resolved.location, url);
    destination.search = url.search;
    return Response.redirect(destination, 301);
  }
  return spaResponse(request, resolved.status === 404 ? 404 : 200, resolved);
}
