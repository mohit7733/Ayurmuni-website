import { CONTENT_SLUGS_PATH, buildContentIndex } from './contentIndex.js';
import {
  CONTENT_ROUTES,
  contentIdOf,
  contentNameOf,
  contentPath,
  contentSlug,
  contentSuffix,
  isContentId,
} from './contentSlug.js';

const KINDS = Object.keys(CONTENT_ROUTES);
const RETRY_MS = 15000;
const STORE_KEY = 'ayurmuni__CONTENT_SLUGS';

let cachedIndex = null;
let pendingIndex = null;
let loadedAt = 0;
let version = 0;
let browserIndex = null;
const listeners = new Set();
const fallbacks = readFallbacks();

function readFallbacks() {
  try {
    return JSON.parse(sessionStorage.getItem(STORE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

const notify = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};

const isIndex = (payload) =>
  Boolean(payload && typeof payload === 'object' && KINDS.every((kind) => payload[kind]?.byId));

const missing = (index) => KINDS.filter((kind) => !index?.[kind]?.byId || index[kind].unavailable);

const browserGetter = async () => {
  const { apiClient } = await import('../services/apiClient.js');
  return async (endpoint) => {
    try {
      const body = await apiClient(endpoint, { method: 'GET' });
      return body && body.success !== false && !body.aborted ? body : null;
    } catch {
      return null;
    }
  };
};

const loadBrowserIndex = () => {
  if (!browserIndex) {
    browserIndex = browserGetter()
      .then(buildContentIndex)
      .catch(() => ({}))
      .finally(() => {
        setTimeout(() => {
          browserIndex = null;
        }, RETRY_MS);
      });
  }
  return browserIndex;
};

const fetchIndex = async () => {
  let index = {};
  try {
    const response = await fetch(CONTENT_SLUGS_PATH, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (response.ok) {
      const payload = await response.json();
      if (isIndex(payload)) index = payload;
    }
  } catch {
    // Static hosts have no index endpoint; build it in the browser.
  }
  const gaps = missing(index);
  if (!gaps.length) return index;
  const local = await loadBrowserIndex();
  const merged = { ...index };
  for (const kind of gaps) {
    if (local[kind] && !local[kind].unavailable) merged[kind] = local[kind];
  }
  return merged;
};

export function prefetchContentSlugs() {
  if (pendingIndex) return pendingIndex;
  if (cachedIndex && (!missing(cachedIndex).length || Date.now() - loadedAt < RETRY_MS)) {
    return Promise.resolve(cachedIndex);
  }
  pendingIndex = fetchIndex()
    .catch(() => ({}))
    .then((index) => {
      const previous = cachedIndex || {};
      cachedIndex = Object.fromEntries(
        KINDS.map((kind) => {
          const next = index[kind];
          const kept = previous[kind];
          return [kind, (!next || next.unavailable) && kept && !kept.unavailable ? kept : next];
        }),
      );
      loadedAt = Date.now();
      pendingIndex = null;
      notify();
      return cachedIndex;
    });
  return pendingIndex;
}

export const contentSlugsVersion = () => version;

export const hasContentIndex = () => Boolean(cachedIndex);

export const subscribeContentSlugs = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const contentEntry = (kind, id) => {
  const value = String(id ?? '').trim();
  return cachedIndex?.[kind]?.byId?.[value] || fallbacks[kind]?.[value] || null;
};

const fallbackId = (kind, slug) =>
  Object.values(fallbacks[kind] || {}).find((entry) => entry.slug === slug)?.id || '';

const knownId = (kind, value) => {
  const section = cachedIndex?.[kind];
  if (section?.byId?.[value]) return value;
  return section?.bySlug?.[value] || fallbackId(kind, value);
};

/** Resolve a URL key to an ID without waiting. Returns null while the index is still needed. */
export function peekContentId(kind, key) {
  const value = String(key ?? '').trim();
  if (!value || isContentId(value)) return value;
  const known = knownId(kind, value);
  if (known) return known;
  if (!cachedIndex) return null;
  return value;
}

const remember = (kind, id, name, description = '') => {
  const existing = contentEntry(kind, id);
  if (existing) return existing;
  const base = contentSlug(name);
  if (!base) return null;
  const taken = knownId(kind, base);
  const slug = (taken && taken !== id) || base === 'weekly' || isContentId(base) ? `${base}-${contentSuffix(id)}` : base;
  const entry = { id, name, slug, ...(kind === 'concern' ? { description } : {}) };
  fallbacks[kind] = { ...(fallbacks[kind] || {}), [id]: entry };
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(fallbacks));
  } catch {
    // Keep the in-memory mapping.
  }
  notify();
  return entry;
};

const rowsOf = (body) => {
  const data = body?.data ?? body;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return data && typeof data === 'object' ? [data] : [];
};

const DETAIL_ENDPOINTS = {
  doctor: (id) => `customers/doctors/?id=${id}`,
  concern: () => 'user/health-categories/',
  yoga: (id) => `yoga/sessions/${id}/`,
  diet: (id) => `patients/diet-plans/?type=all&id=${id}`,
};

/** Find a record the shared index does not list, such as a personal diet plan. */
export async function ensureContentEntry(kind, key) {
  const value = String(key ?? '').trim();
  if (!value) return null;
  await prefetchContentSlugs();
  const known = knownId(kind, value);
  if (known) return contentEntry(kind, known);

  const local = (await loadBrowserIndex())[kind];
  const localId = isContentId(value) ? value : local?.bySlug?.[value];
  const localEntry = localId ? local?.byId?.[localId] : null;
  if (localEntry) return remember(kind, localEntry.id, localEntry.name, localEntry.description);

  if (!isContentId(value) || !DETAIL_ENDPOINTS[kind]) return null;
  const get = await browserGetter();
  const rows = rowsOf(await get(DETAIL_ENDPOINTS[kind](encodeURIComponent(value))));
  const row = rows.find((item) => contentIdOf(kind, item) === value);
  const name = contentNameOf(kind, row);
  return name ? remember(kind, value, name, row?.description || '') : null;
}

/** Readable URL key for a record, or its ID until the name index knows it. */
export function contentKey(kind, id) {
  const value = String(id ?? '').trim();
  return contentEntry(kind, value)?.slug || value;
}

export function contentHref(kind, id, rest = '') {
  const key = contentKey(kind, id);
  return key ? contentPath(kind, key, rest) : CONTENT_ROUTES[kind].prefix;
}

export function concernHref(item) {
  const id = String(item?.id ?? '').trim();
  const key = contentKey('concern', id);
  if (key && key !== id) return contentPath('concern', key);
  const query = `?name=${encodeURIComponent(item?.name || '')}${
    item?.description ? `&desc=${encodeURIComponent(item.description)}` : ''
  }`;
  return `${contentPath('concern', id)}${query}`;
}
