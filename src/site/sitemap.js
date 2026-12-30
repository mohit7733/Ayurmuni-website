import { canonicalOrigin } from './canonical.js';
import { apiBaseUrl } from './httpStatus.js';
import { loadCatalogIndex } from './catalogIndex.js';
import { getServiceCategoryId } from '../home/serviceCategories.js';
import { buildContentSection, contentPath } from './contentSlug.js';

export const SITEMAP_PATH = '/sitemap.xml';

const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const FETCH_TIMEOUT_MS = 8000;

/** Public pages search engines should index. Login, cart, and account pages stay out. */
export const SITEMAP_STATIC_PATHS = [
  '/',
  '/about',
  '/contact',
  '/assessment-prakriti',
  '/consult',
  '/consult/doctors',
  '/consult/general-consultation',
  '/products',
  '/medicines',
  '/packages',
  '/panchakarma',
  '/profile/faq',
  '/profile/legal-policies',
  '/policies/privacy-policy',
  '/policies/terms-policy',
  '/policies/return-policy',
  '/policies/shipping-policy',
  '/policies/refund-policy',
  '/policies/cancellation-policy',
  '/policies/editorial-policy',
  '/policies/grievance-policy',
  '/policies/account-deletion-policy',
  '/policies/medical-disclaimer-policy',
];

const EXCLUDED_PREFIXES = ['/login', '/otp', '/cart', '/checkout', '/profile', '/diet', '/welcome'];

/** Public pages that live under otherwise private prefixes. */
const PUBLIC_INDEX_PATHS = new Set(['/profile/faq', '/profile/legal-policies', '/diet']);

export const isSitemapPath = (pathname) => {
  const path = String(pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  return path === SITEMAP_PATH;
};

const escapeXml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const isExcludedPath = (pathname) => {
  const path = String(pathname || '');
  if (PUBLIC_INDEX_PATHS.has(path)) return false;
  return EXCLUDED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
};

const absoluteUrl = (origin, pathname) => {
  const base = canonicalOrigin(origin).replace(/\/+$/, '');
  const path = String(pathname || '/');
  return path === '/' ? `${base}/` : `${base}${path.startsWith('/') ? path : `/${path}`}`;
};

const readResults = (body) => {
  const data = body?.data ?? body;
  if (Array.isArray(data)) return { results: data, next: null };
  if (Array.isArray(data?.results)) return { results: data.results, next: data.next ?? null };
  if (Array.isArray(body?.results)) return { results: body.results, next: body.next ?? null };
  return { results: [], next: null };
};

const fetchJson = async (url, { fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const fetchAllResults = async (makeUrl, options) => {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const body = await fetchJson(makeUrl(page), options);
    if (!body) break;
    const { results, next } = readResults(body);
    items.push(...results);
    if (!next || results.length === 0) break;
  }
  return items;
};

const isInactiveRecord = (item) => {
  if (!item || typeof item !== 'object') return true;
  if (item.is_deleted === true || item.deleted === true || item.deleted_at) return true;
  const active = item.is_active ?? item.active ?? item.is_published ?? item.is_visible;
  return active === false || active === 0 || active === '0' || active === 'false';
};

const variantIdOf = (item) =>
  String(item?.variant_id ?? item?.id ?? '').trim();

const doctorIdOf = (item) =>
  String(item?.doctor_id ?? item?.id ?? item?.doctorId ?? item?.user_id ?? '').trim();

const isApprovedDoctor = (doctor) => {
  const status = String(doctor?.approval_status ?? doctor?.status ?? '')
    .trim()
    .toLowerCase();
  if (['rejected', 'pending', 'draft', 'inactive', 'disabled', 'blocked', 'suspended'].includes(status)) {
    return false;
  }
  if (doctor?.is_approved === false || doctor?.approved === false) return false;
  if (doctor?.is_active === false) return false;
  return true;
};

const catalogPathFor = (item, fallbackPrefix) => {
  const id = variantIdOf(item);
  if (!id || isInactiveRecord(item)) return null;
  const type = String(item?.item_type ?? '').trim().toLowerCase();
  const prefix = type === 'medicine' ? '/medicines' : type === 'product' ? '/products' : fallbackPrefix;
  return `${prefix}/${encodeURIComponent(id)}`;
};

const loadServiceCategories = async (apiBase, options) => {
  const body = await fetchJson(`${apiBase}customers/dashboard/categories/`, options);
  if (!body) return [];
  const data = body?.data ?? body;
  return Array.isArray(data) ? data : [];
};

const loadCatalogPaths = async (apiBase, categoryId, fallbackPrefix, options) => {
  const query = categoryId
    ? (page) =>
        `${apiBase}customers/products/?page=${page}&page_size=${PAGE_SIZE}&service_category_id=${encodeURIComponent(categoryId)}`
    : (page) => `${apiBase}customers/products/?page=${page}&page_size=${PAGE_SIZE}`;
  const items = await fetchAllResults(query, options);
  return items
    .map((item) => catalogPathFor(item, fallbackPrefix))
    .filter((path) => path && (!categoryId || path.startsWith(fallbackPrefix)));
};

const loadDoctorPaths = async (apiBase, options) => {
  const items = await fetchAllResults(
    (page) => `${apiBase}customers/doctors/?page=${page}&page_size=40`,
    options,
  );
  const doctors = items.filter(
    (item) => item && doctorIdOf(item) && isApprovedDoctor(item) && !isInactiveRecord(item),
  );
  const { byId } = buildContentSection('doctor', doctors);
  return doctors.map((item) => {
    const id = doctorIdOf(item);
    return contentPath('doctor', byId[id]?.slug || id);
  });
};

const dietPlanCount = (body) => {
  const data = body?.data ?? body;
  if (Array.isArray(data)) return data.length;
  if (Array.isArray(data?.results)) return data.results.length;
  const listed = Number(data?.count ?? data?.total ?? body?.count);
  return Number.isFinite(listed) && listed > 0 ? listed : 0;
};

/** Include the Diet listing only when the catalog actually has plans. */
const loadDietPaths = async (apiBase, options) => {
  const body = await fetchJson(`${apiBase}patients/diet-plans/?type=all&page=1&page_size=1`, options);
  return dietPlanCount(body) > 0 ? ['/diet'] : [];
};

const yogaSessionCount = (body) => {
  const data = body?.data ?? body;
  if (Array.isArray(data)) return data.length;
  if (Array.isArray(data?.results)) return data.results.length;
  if (Array.isArray(data?.sessions)) return data.sessions.length;
  const listed = Number(data?.count ?? data?.total ?? body?.count);
  return Number.isFinite(listed) && listed > 0 ? listed : 0;
};

/** Include the Yoga listing only when the catalog actually has sessions. */
const loadYogaPaths = async (apiBase, options) => {
  const body = await fetchJson(`${apiBase}yoga/sessions/?page=1&page_size=1`, options);
  return yogaSessionCount(body) > 0 ? ['/yoga'] : [];
};

const uniquePaths = (paths) => {
  const seen = new Set();
  const ordered = [];
  for (const path of paths) {
    if (!path || isExcludedPath(path) || seen.has(path)) continue;
    seen.add(path);
    ordered.push(path);
  }
  return ordered;
};

export const buildSitemapXml = (paths, origin) => {
  const urls = uniquePaths(paths)
    .map((path) => `  <url>\n    <loc>${escapeXml(absoluteUrl(origin, path))}</loc>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
};

/** Live sitemap: main pages plus current product, medicine, doctor, and Diet URLs. */
export async function buildLiveSitemapXml({
  origin,
  apiBase,
  fetchImpl = fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const base = apiBaseUrl(apiBase);
  const options = { fetchImpl, timeoutMs };
  const paths = [...SITEMAP_STATIC_PATHS];

  try {
    const categories = await loadServiceCategories(base, options);
    const productCategoryId = getServiceCategoryId(categories, 'products');
    const medicineCategoryId = getServiceCategoryId(categories, 'medicine');

    const [index, doctorPaths, dietPaths, yogaPaths] = await Promise.all([
      loadCatalogIndex({ apiBase: base, ...options }),
      loadDoctorPaths(base, options),
      loadDietPaths(base, options),
      loadYogaPaths(base, options),
    ]);
    const catalogPaths = Object.values(index.byId || {})
      .map((entry) => entry.path)
      .filter(Boolean);

    // If the readable-link index is unavailable, keep the current ID links.
    if (!catalogPaths.length) {
      const [productPaths, medicinePaths] = await Promise.all([
        loadCatalogPaths(base, productCategoryId, '/products', options),
        loadCatalogPaths(base, medicineCategoryId, '/medicines', options),
      ]);
      if (!productCategoryId || !medicineCategoryId) {
        const fallback = await loadCatalogPaths(base, null, '/products', options);
        paths.push(
          ...(productCategoryId ? productPaths : fallback.filter((path) => path.startsWith('/products/'))),
          ...(medicineCategoryId ? medicinePaths : fallback.filter((path) => path.startsWith('/medicines/'))),
          ...doctorPaths,
          ...dietPaths,
          ...yogaPaths,
        );
      } else {
        paths.push(...productPaths, ...medicinePaths, ...doctorPaths, ...dietPaths, ...yogaPaths);
      }
    } else {
      paths.push(...catalogPaths, ...doctorPaths, ...dietPaths, ...yogaPaths);
    }
  } catch {
    // Keep the static page list when the catalog is unavailable.
  }

  return buildSitemapXml(paths, origin);
}

export const sitemapHeaders = () => ({
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': 'public, max-age=3600',
});
