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

const catalogVariantId = (item) => {
  const candidates = [
    item?.variant_id,
    item?.variantId,
    item?.variant?.variant_id,
    item?.variant?.id,
  ];
  for (const value of candidates) {
    const id = String(value || '').trim();
    if (id) return id;
  }
  // Cart lines store the cart row id in `id`. That is not a product variant.
  const lineId = String(item?.cart_item_id || '').trim();
  const id = String(item?.id || '').trim();
  if (id && id !== lineId) return id;
  return '';
};

const catalogItemName = (item) =>
  String(
    item?.product_name ||
      item?.product?.name ||
      item?.product?.product_name ||
      item?.variant?.product_name ||
      item?.name ||
      item?.variant_title ||
      item?.variant?.variant_title ||
      item?.title ||
      '',
  ).trim();

const catalogItemVariant = (item) => ({
  size: item?.size || item?.variant?.size,
  weightage: item?.weightage || item?.variant?.weightage,
});

const catalogItemType = (item) =>
  item?.item_type || item?.variant?.item_type || item?.product?.item_type;

export function catalogHref(item, fallbackPrefix = '/products') {
  const id = catalogVariantId(item);
  const indexed = catalogPathForId(id);
  if (indexed) return indexed;
  const name = catalogItemName(item);
  const variant = catalogItemVariant(item);
  const itemType = catalogItemType(item);
  const prefix = catalogDetailPrefix(itemType, fallbackPrefix);
  if (name && (variant.size || variant.weightage)) {
    const path = catalogDetailPath(name, variant, {
      itemType,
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
