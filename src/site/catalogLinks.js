import { CATALOG_SLUGS_PATH } from './catalogIndex.js';
import {
  catalogDetailPath,
  catalogDetailPrefix,
  isCatalogId,
} from './catalogSlug.js';

let cachedIndex = null;
let pendingIndex = null;

const readIndex = (payload) => ({
  byId: payload?.byId && typeof payload.byId === 'object' ? payload.byId : {},
  byPath: payload?.byPath && typeof payload.byPath === 'object' ? payload.byPath : {},
});

export async function prefetchCatalogSlugs() {
  if (cachedIndex) return cachedIndex;
  if (!pendingIndex) {
    pendingIndex = fetch(CATALOG_SLUGS_PATH, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) return readIndex(null);
        return readIndex(await response.json());
      })
      .catch(() => readIndex(null))
      .then((index) => {
        cachedIndex = index;
        pendingIndex = null;
        return index;
      });
  }
  return pendingIndex;
}

export const catalogPathForId = (variantId) => {
  const id = String(variantId || '').trim();
  return cachedIndex?.byId?.[id]?.path || '';
};

export function catalogHref(item, fallbackPrefix = '/products') {
  const id = String(item?.variant_id || item?.variantId || item?.id || '').trim();
  const indexed = catalogPathForId(id);
  if (indexed) return indexed;
  const name = item?.product_name || item?.name || item?.variant_title;
  const prefix = catalogDetailPrefix(item?.item_type, fallbackPrefix);
  if (name && (item?.size || item?.weightage)) {
    const path = catalogDetailPath(name, item, {
      itemType: item?.item_type,
      fallbackPrefix: prefix,
    });
    if (path) return path;
  }
  return id ? `${prefix}/${id}` : prefix;
}

export async function resolveCatalogVariantId(routeKey, fallbackPrefix = '/products') {
  const key = String(routeKey || '').trim();
  if (!key) return '';
  if (isCatalogId(key)) return key;
  const index = await prefetchCatalogSlugs();
  const prefix = fallbackPrefix === '/medicines' ? '/medicines' : '/products';
  return (
    index.byPath[`${prefix}/${key}`] ||
    index.byPath[`/products/${key}`] ||
    index.byPath[`/medicines/${key}`] ||
    ''
  );
}

export function catalogPathForProduct(product, variant, fallbackPrefix = '/products') {
  const id = String(variant?.id ?? variant?.variant_id ?? '').trim();
  const indexed = catalogPathForId(id);
  if (indexed) return indexed;
  return catalogDetailPath(product?.name || product?.product_name, variant, {
    itemType: product?.item_type,
    fallbackPrefix,
  });
}
