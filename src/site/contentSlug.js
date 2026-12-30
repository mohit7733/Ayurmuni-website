import { isCatalogId, slugifyCatalogText } from './catalogSlug.js';
import { normalizePathname } from './spaRoutes.js';

/** Public detail pages that use a readable name in the URL. */
export const CONTENT_ROUTES = {
  doctor: { prefix: '/consult/doctors', param: 'doctorId' },
  concern: { prefix: '/consult/concern', param: 'categoryId' },
  yoga: { prefix: '/yoga', param: 'sessionId' },
  package: { prefix: '/packages', param: 'packageId' },
  diet: { prefix: '/diet', param: 'planId' },
};

const RESERVED = new Set(['weekly']);

const text = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

export const isContentId = (value) => {
  const key = text(value);
  return isCatalogId(key) || /^\d+$/.test(key);
};

export const contentIdOf = (kind, item) => {
  if (!item || typeof item !== 'object') return '';
  if (kind === 'doctor') return text(item.doctor_id ?? item.id ?? item.doctorId ?? item.user_id);
  if (kind === 'concern') return text(item.id ?? item.health_category_id ?? item.category_id);
  if (kind === 'yoga') return text(item.id ?? item.session_id);
  if (kind === 'diet') return text(item.diet_plan_id || item.id);
  return text(item.id);
};

export const contentNameOf = (kind, item) => {
  if (!item || typeof item !== 'object') return '';
  if (kind === 'doctor') {
    const raw =
      text(item.full_name) ||
      text(item.doctor_name) ||
      text(item.name) ||
      [text(item.first_name), text(item.last_name)].filter(Boolean).join(' ');
    if (!raw) return '';
    return /^dr\.?\s/i.test(raw) ? raw : `Dr. ${raw}`;
  }
  if (kind === 'yoga') return text(item.title) || text(item.name);
  if (kind === 'concern') return text(item.name) || text(item.category_name) || text(item.title);
  return text(item.name) || text(item.title);
};

export const contentSlug = (name) => slugifyCatalogText(String(name || '').replace(/['’]/g, ''));

export const contentSuffix = (id) => text(id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase();

/** Assign one unique slug per record. Repeated names get a short ID suffix. */
export const buildContentSection = (kind, items = []) => {
  const byId = {};
  const bySlug = {};
  for (const item of items) {
    const id = contentIdOf(kind, item);
    const name = contentNameOf(kind, item);
    if (!id || !name || byId[id]) continue;
    const base = contentSlug(name);
    if (!base) continue;
    let slug = base;
    if (bySlug[slug] || RESERVED.has(slug) || isContentId(slug)) slug = `${base}-${contentSuffix(id)}`;
    const entry = { id, name, slug };
    if (kind === 'concern') entry.description = text(item.description ?? item.short_description);
    byId[id] = entry;
    bySlug[slug] = id;
  }
  return { byId, bySlug };
};

export const contentRequestParts = (pathname) => {
  const path = normalizePathname(pathname);
  for (const [kind, { prefix }] of Object.entries(CONTENT_ROUTES)) {
    if (!path.startsWith(`${prefix}/`)) continue;
    const [key, ...rest] = path.slice(prefix.length + 1).split('/');
    if (!key || (kind === 'diet' && key === 'weekly')) return null;
    return { kind, prefix, key, rest: rest.length ? `/${rest.join('/')}` : '' };
  }
  return null;
};

export const contentPath = (kind, key, rest = '') =>
  `${CONTENT_ROUTES[kind].prefix}/${encodeURIComponent(String(key))}${rest}`;

const mealPrefix = (meal) => {
  const day = text(meal?.dayKey).replace(/\D/g, '') || '1';
  return `day-${day}-${contentSlug(meal?.mealKey)}`;
};

/** Readable meal link segment, such as day-1-breakfast-oats-porridge. */
export const mealSlug = (meal) => {
  if (!meal?.dayKey || !meal?.mealKey) return text(meal?.id);
  const prefix = mealPrefix(meal);
  const title = contentSlug(meal.title);
  return title && !prefix.endsWith(`-${title}`) ? `${prefix}-${title}` : prefix;
};

export const findMealBySlug = (meals, key) => {
  const slug = text(key).toLowerCase();
  if (!slug) return null;
  const exact = meals.find((meal) => mealSlug(meal) === slug);
  if (exact) return exact;
  return (
    [...meals]
      .sort((a, b) => mealPrefix(b).length - mealPrefix(a).length)
      .find((meal) => {
        const prefix = mealPrefix(meal);
        return slug === prefix || slug.startsWith(`${prefix}-`);
      }) || null
  );
};
