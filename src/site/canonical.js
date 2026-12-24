import { normalizePathname } from './spaRoutes.js';

export const PRODUCTION_ORIGIN = 'https://www.ayurmuni.com';

const PRODUCTION_HOSTS = new Set(['ayurmuni.com', 'www.ayurmuni.com']);

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Filter/search listing paths collapse to the main catalog or search page. */
const FILTER_CANONICAL_PATHS = {
  '/products/category': '/products',
  '/products/top': '/products',
  '/medicines/category': '/medicines',
};

export const canonicalPathname = (pathname) => {
  const path = normalizePathname(pathname);
  if (path === '/home') return '/';
  if (path === '/patient-faq') return '/assessment-prakriti';
  return FILTER_CANONICAL_PATHS[path] || path;
};

export const canonicalOrigin = (originOrUrl) => {
  try {
    const url = new URL(String(originOrUrl || PRODUCTION_ORIGIN), PRODUCTION_ORIGIN);
    if (PRODUCTION_HOSTS.has(url.hostname.toLowerCase())) return PRODUCTION_ORIGIN;
    return url.origin;
  } catch {
    return PRODUCTION_ORIGIN;
  }
};

/** Absolute canonical URL. Filter and search query strings are omitted. */
export const buildCanonicalUrl = ({ origin, pathname } = {}) => {
  const base = canonicalOrigin(origin).replace(/\/+$/, '');
  const path = canonicalPathname(pathname);
  return path === '/' ? `${base}/` : `${base}${path}`;
};

export const canonicalLinkTag = (href) =>
  `<link rel="canonical" href="${escapeHtml(href)}" />`;

/** Keep exactly one canonical tag in an HTML document. */
export const injectCanonicalIntoHtml = (html, href) => {
  const source = String(html || '');
  const tag = canonicalLinkTag(href);
  const stripped = source.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>\s*/gi, '');
  if (/<\/head>/i.test(stripped)) {
    return stripped.replace(/<\/head>/i, `    ${tag}\n  </head>`);
  }
  return `${tag}${stripped}`;
};

export const isHomeAliasPath = (pathname) => normalizePathname(pathname) === '/home';

export const isPatientFaqAliasPath = (pathname) => normalizePathname(pathname) === '/patient-faq';
