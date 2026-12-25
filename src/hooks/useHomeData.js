import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as HomeServices from '../services/homeService';
import * as ProductServices from '../services/productService';
import * as ProfileServices from '../services/profileService';
import { getHomeHeroBanners } from '../services/bannerService';
import { clearApiCache } from '../services/apiClient';
import { isAuthenticated, isGuestUser } from '../services/guestAuth';
import {
  mapCatalogProductItem,
  mapProductCategory,
  normalizeApiList,
} from '../home/catalog';
import {
  FALLBACK_SERVICE_CATEGORIES,
  getServiceCategoryId,
  mapServiceCategory,
  normalizeServiceCategories,
} from '../home/serviceCategories';
import {
  firstDiseaseId,
  launchHomeRequests,
  loadDietPlansForHome,
  loadHomeDoctors,
  loadSuggestedCatalogWhenReady,
  loadYogaForHome,
  once,
  resetHomeRequestMemo,
} from '../home/homeLoaders';
import { SECTION_TITLES } from '../content/sectionTitles';

const SECTION_LABELS = {
  featured: SECTION_TITLES.featuredProducts,
  trending: SECTION_TITLES.trendingNow,
  recently_viewed: SECTION_TITLES.recentlyViewed,
};

const LAZY_SECTIONS = ['banners', 'concerns', 'doctors', 'products', 'yoga', 'diet'];
const PRODUCT_RAILS = ['medicines', 'products', 'recent', 'trending', 'featured'];

const catalogApi = {
  getServiceCategoryId,
  getHomeProducts: HomeServices.getHomeProducts,
  getSuggestedMedicines: HomeServices.getSuggestedMedicines,
  getSuggestedProducts: HomeServices.getSuggestedProducts,
  getSuggestedDoctor: HomeServices.getSuggestedDoctor,
  getDoctorsBrowse: HomeServices.getDoctorsBrowse,
  getSuggestedDietPlans: HomeServices.getSuggestedDietPlans,
  getDietPlansBrowse: HomeServices.getDietPlansBrowse,
  getYogaSession: HomeServices.getYogaSession,
};

/** app resolveHealthDiseaseIds */
export const resolveHealthDiseaseIds = (customer) => {
  if (!customer || typeof customer !== 'object') return [];
  const fromIds = Array.isArray(customer.health_disease_ids) ? customer.health_disease_ids : [];
  const fromObjects = Array.isArray(customer.health_diseases) ? customer.health_diseases : [];
  const ids = [
    ...fromIds.map((id) => String(id ?? '').trim()),
    ...fromObjects.map((item) => String(item?.id ?? item?.health_disease_id ?? '').trim()),
  ].filter(Boolean);
  return Array.from(new Set(ids));
};

const profileFromResponse = (res) => {
  if (!res || res.success === false) return null;
  const data =
    res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : res;
  return data &&
    (data.first_name || data.id || data.customer_id || data.prakriti_progress != null)
    ? data
    : null;
};

const readCustomer = async () => {
  const authed = await isAuthenticated();
  if (!authed || (await isGuestUser())) return { profile: null, authed };
  const res = await ProfileServices.user_profile();
  return { profile: profileFromResponse(res), authed: true };
};

const loadCategories = async () => {
  const res = await HomeServices.getHomeCategory();
  const list = normalizeServiceCategories(res?.data ?? res)
    .map(mapServiceCategory)
    .filter((item) => item.id)
    .sort((a, b) => a.sequence - b.sequence);
  return list.length ? list : FALLBACK_SERVICE_CATEGORIES;
};

const loadBanners = async () => {
  const bannerRes = await getHomeHeroBanners();
  if (Array.isArray(bannerRes?.data)) return bannerRes.data;
  if (Array.isArray(bannerRes)) return bannerRes;
  return [];
};

const loadConcerns = async (cats) => {
  const list = Array.isArray(cats) && cats.length ? cats : FALLBACK_SERVICE_CATEGORIES;
  const medicineId = getServiceCategoryId(list, 'medicine');
  const res = await ProductServices.getHealthCategories(
    medicineId ? { service_category_id: medicineId } : undefined,
  );
  if (res?.success === false) return [];
  return normalizeApiList(res).map(mapProductCategory).filter((item) => item.id);
};

const loadRecentlyViewed = async () => {
  if (!(await isAuthenticated()) || (await isGuestUser())) return [];
  const res = await ProductServices.getProductDiscovery({
    section: 'recently_viewed',
    page: 1,
    page_size: 12,
  });
  if (!res || res.success === false) return [];
  return normalizeApiList(res).map(mapCatalogProductItem).filter(Boolean);
};

const loadSectionProducts = async (section) => {
  const res = await ProductServices.getProducts({ section, page_size: 12 });
  if (!res || res.success === false) return [];
  return normalizeApiList(res).map(mapCatalogProductItem).filter(Boolean);
};

/**
 * Homepage reads start together. A section renders from its own response.
 * Disease-specific doctors, medicines, products, yoga and diet wait only for
 * the profile's disease id, then run in parallel. One failure does not cancel the rest.
 */
export default function useHomeData() {
  const [categories, setCategories] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [storeProducts, setStoreProducts] = useState([]);
  const [medicineProducts, setMedicineProducts] = useState([]);
  const [yogaSessions, setYogaSessions] = useState([]);
  const [dietProducts, setDietProducts] = useState([]);
  const [customerData, setCustomerData] = useState(null);
  const [banners, setBanners] = useState([]);
  const [healthConcerns, setHealthConcerns] = useState([]);
  const [sections, setSections] = useState({
    featured: [],
    trending: [],
    recently_viewed: [],
  });
  const [loading, setLoading] = useState(true);
  const [bannersLoading, setBannersLoading] = useState(true);
  const [sectionStatus, setSectionStatus] = useState(() =>
    Object.fromEntries(LAZY_SECTIONS.map((key) => [key, 'idle'])),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [loadingCustomer, setLoadingCustomer] = useState(true);
  const aliveRef = useRef(true);
  const epochRef = useRef(0);

  const medicineCategoryId = useMemo(
    () => getServiceCategoryId(categories, 'medicine'),
    [categories],
  );

  const fetchCustomerData = useCallback(async () => {
    setLoadingCustomer(true);
    try {
      const { profile } = await readCustomer();
      setCustomerData(profile);
      return profile;
    } catch {
      setCustomerData(null);
      return null;
    } finally {
      setLoadingCustomer(false);
    }
  }, []);

  const loadAll = useCallback(async (isRefresh = false) => {
    const epoch = ++epochRef.current;
    const isCurrent = () => aliveRef.current && epochRef.current === epoch;
    const railsDone = new Set();
    if (isRefresh) {
      clearApiCache();
      resetHomeRequestMemo();
      setRefreshing(true);
    } else {
      setLoading(true);
      setBannersLoading(true);
    }
    const load = (key, fn) => (isRefresh ? fn() : once(key, fn));

    const publish = (key, phase, value) => {
      if (!isCurrent()) return;
      if (phase === 'loading') {
        if (PRODUCT_RAILS.includes(key)) {
          setSectionStatus((prev) => {
            if (isRefresh && prev.products === 'done') return prev;
            return { ...prev, products: 'loading' };
          });
        } else if (LAZY_SECTIONS.includes(key)) {
          setSectionStatus((prev) => {
            if (isRefresh && prev[key] === 'done') return prev;
            return { ...prev, [key]: 'loading' };
          });
        }
        return;
      }

      const list = Array.isArray(value) ? value : [];
      if (key === 'categories') {
        setCategories(list.length ? list : FALLBACK_SERVICE_CATEGORIES);
        setLoading(false);
        return;
      }
      if (key === 'customer') {
        setCustomerData(value?.profile ?? null);
        setLoadingCustomer(false);
        return;
      }
      if (key === 'disease') return;
      if (key === 'banners') {
        setBanners(list);
        setBannersLoading(false);
      } else if (key === 'concerns') {
        setHealthConcerns(list);
      } else if (key === 'doctors') {
        setDoctors(list);
      } else if (key === 'medicines') {
        setMedicineProducts(list);
      } else if (key === 'products') {
        setStoreProducts(list);
      } else if (key === 'recent') {
        setSections((prev) => ({ ...prev, recently_viewed: list }));
      } else if (key === 'trending') {
        setSections((prev) => ({ ...prev, trending: list }));
      } else if (key === 'featured') {
        setSections((prev) => ({ ...prev, featured: list }));
      } else if (key === 'yoga') {
        setYogaSessions(list);
      } else if (key === 'diet') {
        setDietProducts(list);
      }

      if (PRODUCT_RAILS.includes(key)) {
        railsDone.add(key);
        if (PRODUCT_RAILS.every((rail) => railsDone.has(rail))) {
          setSectionStatus((prev) => ({ ...prev, products: 'done' }));
        }
        return;
      }
      if (LAZY_SECTIONS.includes(key)) {
        setSectionStatus((prev) => ({ ...prev, [key]: 'done' }));
      }
    };

    const resolveDisease = async (customer) => {
      let source = customer?.profile;
      if (!source && customer?.authed) {
        const res = await load('guest-profile', () => ProfileServices.user_profile());
        source = profileFromResponse(res);
      }
      const ids = resolveHealthDiseaseIds(source);
      return ids.length > 0 ? ids : null;
    };

    await launchHomeRequests(
      {
        publish,
        loadCategories: () => load('cats', loadCategories),
        loadCustomer: () => load('customer', readCustomer),
        resolveDisease,
        loadBanners: () => load('banners', loadBanners),
        loadTrending: () => load('trending', () => loadSectionProducts('trending')),
        loadFeatured: () => load('featured', () => loadSectionProducts('featured')),
        loadRecent: () => load('recent', loadRecentlyViewed),
        loadConcerns: (cats) => load('concerns', () => loadConcerns(cats)),
        loadDoctors: (ids) => load('doctors', () => loadHomeDoctors(firstDiseaseId(ids), catalogApi)),
        loadMedicines: (ids, categoriesP) =>
          load('medicines', () => loadSuggestedCatalogWhenReady('medicines', ids, categoriesP, catalogApi)),
        loadProducts: (ids, categoriesP) =>
          load('products', () => loadSuggestedCatalogWhenReady('products', ids, categoriesP, catalogApi)),
        loadYoga: (ids) => load('yoga', () => loadYogaForHome(firstDiseaseId(ids), catalogApi)),
        // Browse diet plans are public; do not gate this rail on login (suggested still used when possible).
        loadDiet: (ids) => load('diet', () => loadDietPlansForHome(firstDiseaseId(ids), catalogApi)),
      },
      { isCurrent },
    );

    if (isCurrent() && isRefresh) setRefreshing(false);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    loadAll(false);
    return () => {
      aliveRef.current = false;
    };
  }, [loadAll]);

  const isSectionDone = useCallback((key) => sectionStatus[key] === 'done', [sectionStatus]);
  const allSectionsDone = LAZY_SECTIONS.every((key) => sectionStatus[key] === 'done');

  return {
    categories,
    doctors,
    storeProducts,
    medicineProducts,
    yogaSessions,
    dietProducts,
    customerData,
    banners,
    healthConcerns,
    sections,
    sectionLabels: SECTION_LABELS,
    loading,
    bannersLoading,
    loadingMore: !allSectionsDone,
    allSectionsDone,
    isSectionDone,
    refreshing,
    loadingCustomer,
    medicineCategoryId,
    refreshHomeData: () => loadAll(true),
    fetchCustomerData,
  };
}
