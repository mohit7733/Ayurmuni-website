import {
  mapCatalogProductItem,
  mapDietPlanForHome,
  normalizeApiList,
  normalizeYogaSessionList,
} from './catalog';
import { normalizeDietPlanList } from '../diet/utils';
import { isProductOutOfStock } from '../product/stock';

const flights = new Map();

/** One in-flight promise per key. Cleared when it settles so a later refresh can refetch. */
export const once = (key, fn) => {
  if (!flights.has(key)) {
    const pending = Promise.resolve()
      .then(fn)
      .finally(() => {
        if (flights.get(key) === pending) flights.delete(key);
      });
    flights.set(key, pending);
  }
  return flights.get(key);
};

export const resetHomeRequestMemo = () => {
  flights.clear();
};

const parseHomeProducts = (res) => {
  if (!res || res.success === false) return [];
  return normalizeApiList(res).map(mapCatalogProductItem).filter(Boolean);
};

export const firstDiseaseId = (diseaseIds) =>
  Array.isArray(diseaseIds) && diseaseIds.length ? diseaseIds[0] : null;

const HOME_PRODUCTS_LIMIT = 12;

/** Identical customers/products/ queries in flight share one request. */
export const fetchHomeProducts = (api, params) => {
  const key = `home-products:${params.service_category_id || ''}:${params.health_disease_id || ''}`;
  return once(key, async () =>
    parseHomeProducts(
      await api.getHomeProducts({ ...params, page: 1, page_size: HOME_PRODUCTS_LIMIT }),
    ),
  );
};

/**
 * Disease-filtered browse, then category-only browse, only if the previous list is empty.
 * The second call does not start until the first has returned nothing.
 */
export const loadCatalogFallback = async (kind, categories, diseaseIds, api) => {
  const serviceCategoryId = api.getServiceCategoryId(
    categories,
    kind === 'medicines' ? 'medicine' : 'products',
  );
  const primaryId = firstDiseaseId(diseaseIds);
  const attempts = [];
  if (primaryId) attempts.push({ service_category_id: serviceCategoryId, health_disease_id: primaryId });
  attempts.push(serviceCategoryId ? { service_category_id: serviceCategoryId } : {});
  for (const attempt of attempts) {
    try {
      const items = await fetchHomeProducts(api, attempt);
      const list = kind === 'products' ? items.filter((item) => !isProductOutOfStock(item)) : items;
      if (list.length > 0) return list;
    } catch {
      // try the next attempt
    }
  }
  return [];
};

/**
 * Suggested catalog starts as soon as the disease id is known.
 * Category lookup is awaited only when a fallback browse is actually required.
 */
export const loadSuggestedCatalogWhenReady = async (kind, diseaseIds, categoriesPromise, api) => {
  const firstId = firstDiseaseId(diseaseIds);
  if (firstId) {
    try {
      const suggested = parseHomeProducts(
        kind === 'medicines'
          ? await api.getSuggestedMedicines({ health_disease_id: firstId })
          : await api.getSuggestedProducts({ health_disease_id: firstId }),
      );
      const available =
        kind === 'products' ? suggested.filter((item) => !isProductOutOfStock(item)) : suggested;
      if (available.length > 0) return available;
    } catch {
      // suggested endpoint failed — browse fallback below
    }
  }
  const categories = await categoriesPromise;
  return loadCatalogFallback(kind, categories, firstId ? diseaseIds : null, api);
};

const parseDoctorList = (res) =>
  normalizeApiList(res).filter(
    (item) =>
      item &&
      (item.id || item.doctor_id) &&
      String(item.full_name || item.name || item.doctor_name || '').trim(),
  );

/** Suggested doctors, then browse, only when the suggested list is empty or the call fails. */
export const loadHomeDoctors = async (healthDiseaseId, api) => {
  if (healthDiseaseId) {
    try {
      const suggested = parseDoctorList(
        await api.getSuggestedDoctor({ health_disease_id: healthDiseaseId }),
      );
      if (suggested.length > 0) return suggested;
    } catch {
      // browse fallback below
    }
    return parseDoctorList(await api.getDoctorsBrowse({ health_disease_id: healthDiseaseId }));
  }
  return parseDoctorList(await api.getDoctorsBrowse());
};

/** Suggested diet plans, then browse — browse is public so guests/logged-out still get a rail. */
export const loadDietPlansForHome = async (healthDiseaseId, api) => {
  const toCards = (response) =>
    normalizeDietPlanList(response).map(mapDietPlanForHome).filter((item) => item.id);

  if (healthDiseaseId) {
    try {
      const suggested = toCards(
        await api.getSuggestedDietPlans({ health_disease_id: healthDiseaseId }),
      );
      if (suggested.length > 0) return suggested;
    } catch {
      // browse fallback below
    }
    try {
      const diseaseBrowse = toCards(
        await api.getDietPlansBrowse({ health_disease_id: healthDiseaseId }),
      );
      if (diseaseBrowse.length > 0) return diseaseBrowse;
    } catch {
      // unfiltered browse below
    }
  }

  try {
    return toCards(await api.getDietPlansBrowse());
  } catch {
    return [];
  }
};

export const loadYogaForHome = async (healthDiseaseId, api) => {
  const res = await api.getYogaSession(healthDiseaseId ? { health_disease_id: healthDiseaseId } : undefined);
  return normalizeYogaSessionList(res);
};

/**
 * Starts every independent homepage read immediately.
 * Disease-specific reads wait only for the profile disease id, then run together.
 * A rejected read is reported as done with `undefined` and does not cancel the others.
 */
export function launchHomeRequests(io, { onEvent, now = () => Date.now(), isCurrent = () => true } = {}) {
  const origin = now();
  const stamp = (phase, name) => onEvent?.({ phase, name, at: now() - origin });

  const run = (name, fn) => {
    stamp('start', name);
    io.publish?.(name, 'loading');
    return Promise.resolve()
      .then(() => (isCurrent() ? fn() : undefined))
      .then((value) => {
        stamp('end', name);
        if (isCurrent()) io.publish?.(name, 'done', value);
        return value;
      })
      .catch(() => {
        stamp('end', name);
        if (isCurrent()) io.publish?.(name, 'done', undefined);
        return undefined;
      });
  };

  const categoriesP = run('categories', () => io.loadCategories());
  const customerP = run('customer', () => io.loadCustomer());
  const diseaseP = customerP.then((customer) => {
    if (!isCurrent()) return null;
    return run('disease', () => io.resolveDisease(customer));
  });

  const bannersP = run('banners', () => io.loadBanners());
  const trendingP = run('trending', () => io.loadTrending());
  const featuredP = run('featured', () => io.loadFeatured());
  const recentP = run('recent', () => io.loadRecent());
  const concernsP = categoriesP.then((cats) => run('concerns', () => io.loadConcerns(cats)));

  const personalizedP = diseaseP.then((ids) => {
    if (!isCurrent()) return null;
    return Promise.allSettled([
      run('doctors', () => io.loadDoctors(ids)),
      run('medicines', () => io.loadMedicines(ids, categoriesP)),
      run('products', () => io.loadProducts(ids, categoriesP)),
      run('yoga', () => io.loadYoga(ids)),
      run('diet', () => io.loadDiet(ids)),
    ]);
  });

  return Promise.allSettled([
    categoriesP,
    customerP,
    bannersP,
    trendingP,
    featuredP,
    recentP,
    concernsP,
    personalizedP,
  ]);
}
