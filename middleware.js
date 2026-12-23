import {
  buildCanonicalUrl,
  injectCanonicalIntoHtml,
  isHomeAliasPath,
} from './src/site/canonical.js';
import { NOT_FOUND_HTML, resolveDocumentStatus } from './src/site/httpStatus.js';

export const config = {
  matcher: ['/((?!assets/|images/|fonts/|videos/|.*\\..*).*)'],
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

async function spaResponse(request, status) {
  const url = new URL(request.url);
  const canonical = buildCanonicalUrl({ origin: url.origin, pathname: url.pathname });
  try {
    const index = await fetch(new URL('/index.html', request.url), {
      headers: { accept: 'text/html' },
    });
    if (index.ok) {
      const html = injectCanonicalIntoHtml(await index.text(), canonical);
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
  if (isHomeAliasPath(url.pathname)) {
    const destination = new URL('/', url);
    destination.search = url.search;
    return Response.redirect(destination, 301);
  }

  const resolved = await resolveDocumentStatus(url.pathname, {
    apiBase: process.env.VITE_API_BASE || process.env.API_BASE,
  });
  return spaResponse(request, resolved.status === 404 ? 404 : 200);
}
