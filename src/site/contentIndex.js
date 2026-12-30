import { getServiceCategoryId } from '../home/serviceCategories.js';
import { buildContentSection, contentIdOf, contentPath, contentRequestParts, isContentId } from './contentSlug.js';

export const CONTENT_SLUGS_PATH = '/content-slugs';

const DEFAULT_API_BASE = 'https://ayurmuni.aimantra.info/';
const MAX_PAGES = 50;
const FETCH_TIMEOUT_MS = 8000;
const INDEX_TTL_MS = 5 * 60 * 1000;

let memoryIndex = null;
let memoryIndexAt = 0;
let memoryIndexKey = '';
let pendingIndex = null;

export const isContentSlugsPath = (pathname) =>
  String(pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '') === CONTENT_SLUGS_PATH;

const readList = (body) => {
  if (!body || body.success === false) return null;
  const data = body.data ?? body;
  if (Array.isArray(data)) return { results: data, next: body.next ?? null, paged: 'next' in body };
  if (data && typeof data === 'object') {
    for (const key of ['results', 'sessions', 'yoga_sessions', 'diet_plans', 'plans', 'categories', 'health_categories', 'items']) {
      if (Array.isArray(data[key])) {
        return { results: data[key], next: data.next ?? body.next ?? null, paged: 'next' in data || 'next' in body };
      }
    }
  }
  return { results: [], next: null, paged: true };
};

const isActive = (item) => {
  if (!item || typeof item !== 'object') return false;
  if (item.is_deleted === true || item.deleted === true || item.deleted_at) return false;
  const active = item.is_active ?? item.active ?? item.is_published;
  return !(active === false || active === 0 || active === '0' || active === 'false');
};

const isApprovedDoctor = (doctor) => {
  const status = String(doctor?.approval_status ?? doctor?.status ?? '').trim().toLowerCase();
  if (['rejected', 'pending', 'draft', 'inactive', 'disabled', 'blocked', 'suspended'].includes(status)) return false;
  return doctor?.is_approved !== false && doctor?.approved !== false;
};

const fetchAll = async (kind, get, endpoint, pageSize) => {
  const items = [];
  const seen = new Set();
  const joiner = endpoint.includes('?') ? '&' : '?';
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const list = readList(await get(`${endpoint}${joiner}page=${page}&page_size=${pageSize}`));
    if (!list) return page === 1 ? null : items;
    let added = 0;
    for (const item of list.results) {
      const id = contentIdOf(kind, item);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      items.push(item);
      added += 1;
    }
    if (!added) break;
    if (list.paged ? !list.next : list.results.length < pageSize) break;
  }
  return items;
};

const loadConcerns = async (get) => {
  const categories = readList(await get('customers/dashboard/categories/'))?.results || [];
  const medicineId = getServiceCategoryId(categories, 'medicine');
  const [all, scoped] = await Promise.all([
    get('customers/health-categories/'),
    medicineId ? get(`customers/health-categories/?service_category_id=${encodeURIComponent(medicineId)}`) : null,
  ]);
  const lists = [readList(all), readList(scoped)].filter(Boolean);
  if (!lists.length) return null;
  return lists.flatMap((list) => list.results);
};

/** Build readable-link maps. `get(endpoint)` returns the parsed API body or null. */
export async function buildContentIndex(get) {
  const [doctors, concerns, yoga, packages, diets] = await Promise.all([
    fetchAll('doctor', get, 'customers/doctors/', 40),
    loadConcerns(get),
    fetchAll('yoga', get, 'yoga/sessions/', 100),
    fetchAll('package', get, 'packages/plans/', 100),
    fetchAll('diet', get, 'patients/diet-plans/?type=all', 50),
  ]);
  const section = (kind, items, filter = isActive) =>
    items ? buildContentSection(kind, items.filter(filter)) : { ...buildContentSection(kind), unavailable: true };
  return {
    doctor: section('doctor', doctors, (item) => isActive(item) && isApprovedDoctor(item)),
    concern: section('concern', concerns),
    yoga: section('yoga', yoga),
    package: section('package', packages),
    diet: section('diet', diets),
  };
}

const serverGetter = (apiBase, fetchImpl, timeoutMs) => {
  const raw = String(apiBase || DEFAULT_API_BASE).trim() || DEFAULT_API_BASE;
  const base = raw.endsWith('/') ? raw : `${raw}/`;
  const once = async (endpoint) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${base}${endpoint}`, {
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
  return async (endpoint) => (await once(endpoint)) || (fetchImpl === fetch ? once(endpoint) : null);
};

export async function loadContentIndex({ apiBase, fetchImpl, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  if (fetchImpl && fetchImpl !== fetch) return buildContentIndex(serverGetter(apiBase, fetchImpl, timeoutMs));
  const key = String(apiBase || '');
  if (memoryIndex && memoryIndexKey === key && Date.now() - memoryIndexAt < INDEX_TTL_MS) return memoryIndex;
  if (pendingIndex?.key === key) return pendingIndex.promise;
  const promise = buildContentIndex(serverGetter(apiBase, fetch, timeoutMs))
    .then((index) => {
      if (Object.values(index).every((section) => !section.unavailable)) {
        memoryIndex = index;
        memoryIndexAt = Date.now();
        memoryIndexKey = key;
      }
      return index;
    })
    .finally(() => {
      pendingIndex = null;
    });
  pendingIndex = { key, promise };
  return promise;
}

/** Old ID links redirect to the readable slug. */
export async function contentRedirect(pathname, options = {}) {
  const parts = contentRequestParts(pathname);
  if (!parts || !isContentId(parts.key)) return '';
  const index = await loadContentIndex(options);
  const entry = index[parts.kind]?.byId?.[parts.key];
  return entry ? contentPath(parts.kind, entry.slug, parts.rest) : '';
}

/** Map a readable slug back to its ID; unknown keys are returned unchanged. */
export async function contentIdForKey(kind, key, options = {}) {
  if (!key || isContentId(key)) return key;
  const index = await loadContentIndex(options);
  return index[kind]?.bySlug?.[key] || key;
}
