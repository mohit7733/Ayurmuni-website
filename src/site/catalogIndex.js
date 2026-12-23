import { apiBaseUrl, readCatalogProduct } from './httpStatus.js';
import {
  catalogDetailPath,
  catalogRequestParts,
  isCatalogId,
} from './catalogSlug.js';
import { getServiceCategoryId } from '../home/serviceCategories.js';

export const CATALOG_SLUGS_PATH = '/catalog-slugs';

const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const FETCH_TIMEOUT_MS = 8000;
const INDEX_TTL_MS = 5 * 60 * 1000;

let memoryIndex = null;
let memoryIndexAt = 0;
let memoryIndexKey = '';

export const isCatalogSlugsPath = (pathname) => {
  const path = String(pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  return path === CATALOG_SLUGS_PATH;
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

const fetchJsonRetry = async (url, options, attempts = 3) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const body = await fetchJson(url, options);
    if (body) return body;
  }
  return null;
};

const mapPool = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) || 0 }, run));
  return results;
};

const fetchAllResults = async (makeUrl, options) => {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const body = await fetchJson(makeUrl(page), options);
    if (!body) return page === 1 ? null : items;
    const { results, next } = readResults(body);
    items.push(...results);
    if (!next || results.length === 0) break;
  }
  return items;
};

const isInactive = (item) => {
  if (!item || typeof item !== 'object') return true;
  if (item.is_deleted === true || item.deleted === true || item.deleted_at) return true;
  const active = item.is_active ?? item.active ?? item.is_published ?? item.is_visible;
  if (active === false || active === 0 || active === '0' || active === 'false') return true;
  const status = String(item.status || item.product_status || item.variant_status || '')
    .trim()
    .toLowerCase();
  return ['deleted', 'inactive', 'disabled', 'archived', 'unpublished', 'removed'].includes(status);
};

const variantIdOf = (item) => String(item?.id ?? item?.variant_id ?? '').trim();

const loadServiceCategories = async (apiBase, options) => {
  const body = await fetchJson(`${apiBase}customers/dashboard/categories/`, options);
  if (!body) return [];
  const data = body?.data ?? body;
  return Array.isArray(data) ? data : [];
};

const loadCatalogList = async (apiBase, categoryId, options) => {
  const query = categoryId
    ? (page) =>
        `${apiBase}customers/products/?page=${page}&page_size=${PAGE_SIZE}&service_category_id=${encodeURIComponent(categoryId)}`
    : (page) => `${apiBase}customers/products/?page=${page}&page_size=${PAGE_SIZE}`;
  return fetchAllResults(query, options);
};

const emptyIndex = () => ({ byId: {}, byPath: {}, unavailable: false });

const rememberPath = (index, entry) => {
  index.byId[entry.variantId] = entry;
  index.byPath[entry.path] = entry.variantId;
};

const assignPaths = (rows) => {
  const index = emptyIndex();
  const used = new Map();
  for (const row of rows) {
    const basePath = catalogDetailPath(row.name, row.variant, {
      itemType: row.itemType,
      fallbackPrefix: row.itemType === 'medicine' ? '/medicines' : '/products',
    });
    if (!basePath || !row.variantId) continue;
    const count = used.get(basePath) || 0;
    used.set(basePath, count + 1);
    const path =
      count === 0
        ? basePath
        : catalogDetailPath(row.name, row.variant, {
            itemType: row.itemType,
            suffix: row.variantId.slice(0, 8),
          });
    rememberPath(index, {
      variantId: row.variantId,
      productId: row.productId,
      name: row.name,
      itemType: row.itemType,
      path,
      slug: path.split('/').pop(),
    });
  }
  return index;
};

/** Build the live map from catalog IDs and readable product links. */
export async function buildCatalogIndex({
  apiBase,
  fetchImpl = fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const base = apiBaseUrl(apiBase);
  const options = { fetchImpl, timeoutMs };
  const categories = await loadServiceCategories(base, options);
  const productCategoryId = getServiceCategoryId(categories, 'products');
  const medicineCategoryId = getServiceCategoryId(categories, 'medicine');

  const lists = await Promise.all([
    loadCatalogList(base, productCategoryId, options),
    loadCatalogList(base, medicineCategoryId, options),
  ]);
  if (lists.some((list) => list == null) && !productCategoryId && !medicineCategoryId) {
    const fallback = await loadCatalogList(base, null, options);
    if (!fallback) return { ...emptyIndex(), unavailable: true };
    lists.push(fallback);
  }
  if (lists.every((list) => list == null)) return { ...emptyIndex(), unavailable: true };

  const seeds = [];
  const seenProducts = new Set();
  for (const item of lists.flatMap((list) => list || [])) {
    if (!item || isInactive(item)) continue;
    const variantId = String(item.variant_id ?? item.id ?? '').trim();
    const productId = String(item.product_id ?? item.id ?? variantId).trim();
    if (!variantId) continue;
    seeds.push({ item, variantId, productId });
    seenProducts.add(productId);
  }

  const details = new Map();
  const detailIds = [...new Set(seeds.map((seed) => seed.variantId))];
  await mapPool(detailIds, 4, async (variantId) => {
    const body = await fetchJsonRetry(
      `${base}customers/products/?variant_id=${encodeURIComponent(variantId)}`,
      options,
    );
    const product = readCatalogProduct(body);
    if (product) details.set(variantId, product);
  });

  const rows = [];
  const seenVariants = new Set();
  for (const seed of seeds) {
    const product = details.get(seed.variantId);
    const name = String(product?.name || product?.product_name || seed.item.product_name || seed.item.name || '').trim();
    const itemType = String(product?.item_type || seed.item.item_type || 'product')
      .trim()
      .toLowerCase();
    const variants = Array.isArray(product?.variants) && product.variants.length
      ? product.variants
      : [{ id: seed.variantId, variant_id: seed.variantId }];
    for (const variant of variants) {
      if (isInactive(variant)) continue;
      const variantId = variantIdOf(variant) || seed.variantId;
      if (!variantId || seenVariants.has(variantId)) continue;
      seenVariants.add(variantId);
      rows.push({
        variantId,
        productId: String(product?.id || seed.productId),
        name,
        itemType: itemType === 'medicine' ? 'medicine' : 'product',
        variant,
      });
    }
  }

  return assignPaths(rows);
}

export async function loadCatalogIndex(options = {}) {
  const key = String(options.apiBase || '');
  const fresh = memoryIndex && memoryIndexKey === key && Date.now() - memoryIndexAt < INDEX_TTL_MS;
  if (fresh && !options.fetchImpl) return memoryIndex;
  const index = await buildCatalogIndex(options);
  if (!options.fetchImpl && !index.unavailable) {
    memoryIndex = index;
    memoryIndexAt = Date.now();
    memoryIndexKey = key;
  }
  return index;
}

export const catalogIndexPayload = (index) => ({
  byId: index?.byId || {},
  byPath: index?.byPath || {},
});

/**
 * Resolve a product or medicine URL.
 * Old ID links and short aliases redirect to the readable slug.
 */
export async function resolveCatalogRequest(pathname, options = {}) {
  const parts = catalogRequestParts(pathname);
  if (!parts) return { missing: true };
  const index = await loadCatalogIndex(options);
  const requestedPath = `${parts.prefix}/${parts.key}`;

  if (isCatalogId(parts.key)) {
    const entry = index.byId[parts.key];
    if (entry?.path && (parts.alias || entry.path !== requestedPath)) {
      return { redirect: entry.path, variantId: entry.variantId, entry };
    }
    return { variantId: parts.key, entry: entry || null, unavailable: index.unavailable };
  }

  if (index.unavailable) return { unavailable: true, key: parts.key };

  const direct = index.byPath[requestedPath] || index.byPath[`/products/${parts.key}`] || index.byPath[`/medicines/${parts.key}`];
  if (!direct) return { missing: true };
  const entry = index.byId[direct];
  if (entry?.path && entry.path !== `${parts.prefix}/${parts.key}`) {
    return { redirect: entry.path, variantId: entry.variantId, entry };
  }
  if (parts.alias && entry?.path) {
    return { redirect: entry.path, variantId: entry.variantId, entry };
  }
  return { variantId: direct, entry };
}
