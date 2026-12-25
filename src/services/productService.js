import { apiClient } from './apiClient';
import { normalizeApiList } from '../home/catalog';

const appendQueryParam = (query, key, value) => {
  if (value !== undefined && value !== null && String(value).trim() !== '') {
    query.append(key, String(value));
  }
};

export const getProducts = async (params = {}) => {
  const query = new URLSearchParams();
  [
    'id',
    'section',
    'page',
    'page_size',
    'service_category_id',
    'search',
    'product_subcategory_id',
    'health_category_id',
    'health_disease_id',
    'brand_name_id',
    'category_id',
    'variant_id',
    // Server-side filters / sort (same params the app sends).
    'min_price',
    'max_price',
    'min_rating',
    'dosha_type',
    'sort',
  ].forEach((key) => appendQueryParam(query, key, params[key]));
  const qs = query.toString();
  return apiClient(
    qs ? `customers/products/?${qs}` : 'customers/products/',
    { method: 'GET' },
  );
};

/** GET favorites/products/ - the customer's saved products (array or paged `{results}`). */
export const getWishlistProducts = async () =>
  apiClient('favorites/products/', { method: 'GET' });

export const getHealthCategories = async (options = {}) => {
  const query = new URLSearchParams();
  appendQueryParam(query, 'id', options.id);
  appendQueryParam(query, 'service_category_id', options.service_category_id);
  const qs = query.toString();
  const response = await apiClient(
    qs
      ? `customers/health-categories/?${qs}`
      : 'customers/health-categories/',
    { method: 'GET' },
  );
  if (response?.success !== false) return response;
  const legacyId = options.id || options.service_category_id;
  const legacyQuery = legacyId
    ? `user/health-categories/?category_id=${encodeURIComponent(String(legacyId))}`
    : 'user/health-categories/';
  return apiClient(legacyQuery, { method: 'GET' }, false);
};

export const getHealthDiseases = async (params = {}) => {
  const query = new URLSearchParams();
  // Backend PublicHealthDiseaseListAPI filters on health_category_id; keep category_id for legacy.
  const healthCategoryId = String(
    params?.health_category_id ?? '',
  ).trim();
  if (healthCategoryId) {
    query.set('health_category_id', String(healthCategoryId).trim());
  }
  if (params?.category_id) {
    query.set('category_id', String(params?.category_id).trim());
  }
  const qs = query.toString();
  return apiClient(
    qs ? `user/health-diseases/?${qs}` : 'user/health-diseases/',
    { method: 'GET' },
  );
};

/** Concern-level metadata (includes Super Admin symptoms when present). */
export const getUserHealthCategories = async () =>
  apiClient('user/health-categories/', { method: 'GET' }, false);

export const PRODUCT_PAGE_SIZE = 20;

export const hasMoreProductPages = (response, resultsLength, pageSize = PRODUCT_PAGE_SIZE) => {
  const data = response?.data;
  if (data && typeof data === 'object' && data.next != null && data.next !== '') {
    return true;
  }
  if (
    data &&
    typeof data === 'object' &&
    typeof data.count === 'number' &&
    typeof data.page === 'number'
  ) {
    return data.page * pageSize < data.count;
  }
  return resultsLength >= pageSize;
};

const PUBLIC_CATEGORY_PAGE_SIZE = 50;
const PUBLIC_CATEGORY_MAX_PAGES = 20;
const PUBLIC_CATEGORY_DETAIL_BATCH = 6;

const readProductDetail = (response) => {
  const raw = response?.data ?? response;
  if (Array.isArray(raw)) return raw[0] || null;
  if (Array.isArray(raw?.results)) return raw.results[0] || null;
  return raw && typeof raw === 'object' ? raw : null;
};

/** Build shop filters from public product details when the categories API needs a login. */
export const categoriesFromProductDetails = (details, parentId, serviceCategoryId) => {
  const parent = String(parentId || '').trim();
  const service = String(serviceCategoryId || '').trim();
  const seen = new Map();

  for (const item of details || []) {
    if (!item || typeof item !== 'object') continue;
    if (service && String(item.service_category_id || '').trim() && String(item.service_category_id) !== service) {
      continue;
    }

    if (parent) {
      if (String(item.product_category_id || '').trim() !== parent) continue;
      const id = String(item.product_subcategory_id || '').trim();
      const name = String(item.product_subcategory || item.product_subcategory_name || '').trim();
      if (!id || !name || seen.has(id)) continue;
      seen.set(id, {
        id,
        name,
        parent_id: parent,
        image_url: item.product_subcategory_image_url || '',
      });
      continue;
    }

    const id = String(item.product_category_id || '').trim();
    const name = String(item.product_category_name || '').trim();
    if (!id || !name || seen.has(id)) continue;
    seen.set(id, { id, name });
  }

  return [...seen.values()];
};

const listPublicCatalogProducts = async (serviceCategoryId) => {
  const items = [];
  for (let page = 1; page <= PUBLIC_CATEGORY_MAX_PAGES; page += 1) {
    const response = await getProducts({
      page,
      page_size: PUBLIC_CATEGORY_PAGE_SIZE,
      ...(serviceCategoryId ? { service_category_id: serviceCategoryId } : {}),
    });
    if (response?.success === false) break;
    const batch = normalizeApiList(response);
    items.push(...batch);
    if (!hasMoreProductPages(response, batch.length, PUBLIC_CATEGORY_PAGE_SIZE)) break;
  }
  return items;
};

const loadPublicProductCategories = async (parentId, serviceCategoryId) => {
  const products = await listPublicCatalogProducts(serviceCategoryId);
  const firstVariantByProduct = new Map();
  for (const product of products) {
    const variantId = String(product?.variant_id || '').trim();
    if (!variantId) continue;
    const productId = String(product?.product_id || variantId).trim();
    if (!firstVariantByProduct.has(productId)) firstVariantByProduct.set(productId, variantId);
  }

  const variantIds = [...firstVariantByProduct.values()];
  const details = [];
  for (let i = 0; i < variantIds.length; i += PUBLIC_CATEGORY_DETAIL_BATCH) {
    const chunk = variantIds.slice(i, i + PUBLIC_CATEGORY_DETAIL_BATCH);
    const rows = await Promise.all(
      chunk.map(async (variantId) => {
        try {
          return readProductDetail(await getProductByVariant(variantId));
        } catch {
          return null;
        }
      }),
    );
    details.push(...rows);
  }

  return categoriesFromProductDetails(details, parentId, serviceCategoryId);
};

export const getProductCategories = async (parentId, serviceCategoryId) => {
  const query = new URLSearchParams();
  if (parentId) query.set('id', String(parentId));
  if (serviceCategoryId) query.set('service_category_id', String(serviceCategoryId));
  const qs = query.toString();
  const response = await apiClient(
    qs ? `customers/product-categories/?${qs}` : 'customers/product-categories/',
    { method: 'GET' },
  );
  if (response?.success !== false) return response;

  try {
    const data = await loadPublicProductCategories(parentId, serviceCategoryId);
    if (data.length) return { success: true, data };
  } catch {
    /* keep the original categories failure */
  }
  return response;
};

export const getProductByVariant = async (variantId) =>
  apiClient(`customers/products/?variant_id=${encodeURIComponent(String(variantId))}`, {
    method: 'GET',
  });

export const PRODUCT_SECTION_LABELS = {
  home: 'For you',
  featured: 'Featured',
  personalized: 'Picked for you',
  trending: 'Trending',
  best_sellers: 'Best sellers',
  new_arrivals: 'New arrivals',
  related: 'Customers also bought',
  similar: 'Similar products',
  recently_viewed: 'Recently viewed',
};

export const getProductDiscovery = async ({
  section,
  productId,
  page = 1,
  page_size = 12,
} = {}) => {
  const query = new URLSearchParams();
  appendQueryParam(query, 'section', section);
  appendQueryParam(query, 'product_id', productId);
  appendQueryParam(query, 'page', page);
  appendQueryParam(query, 'page_size', page_size);
  const qs = query.toString();
  return apiClient(
    qs ? `customers/products/discovery/?${qs}` : 'customers/products/discovery/',
    { method: 'GET' },
  );
};

export const getReviews = async (payload = {}) => {
  const query = new URLSearchParams();
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      query.set(key, String(value));
    }
  });
  const qs = query.toString();
  return apiClient(qs ? `review/?${qs}` : 'review/', { method: 'GET' });
};

export const toggleWishlistProduct = async (variantId) =>
  apiClient(`favorites/products/?variant_id=${encodeURIComponent(String(variantId))}`, {
    method: 'POST',
  });

export const getStockNotifyRequests = async () =>
  apiClient('favorites/notify-me/', { method: 'GET' });

export const toggleStockNotify = async (variantId) =>
  apiClient(`favorites/notify-me/?variant_id=${encodeURIComponent(String(variantId))}`, {
    method: 'POST',
  });
