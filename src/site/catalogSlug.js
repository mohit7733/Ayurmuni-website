import { catalogPackSize } from './pageTitles.js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isCatalogId = (value) => UUID_RE.test(String(value || '').trim());

export const slugifyCatalogText = (value) =>
  String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Pack size in the URL, such as "100g", matching the sheet example. */
export const catalogPackSlug = (variant) => slugifyCatalogText(catalogPackSize(variant)).replace(/-/g, '');

export const catalogSlug = (name, variant) => {
  let base = slugifyCatalogText(name);
  const pack = catalogPackSlug(variant);
  if (!base) return pack;
  if (!pack) return base;
  // Cart titles already include the pack ("Kwath - 110 g"). Do not append it again.
  const loosePack = slugifyCatalogText(catalogPackSize(variant));
  if (base === pack || base.endsWith(`-${pack}`)) return base;
  if (loosePack && (base === loosePack || base.endsWith(`-${loosePack}`))) {
    base = base.slice(0, base.length - loosePack.length).replace(/-+$/, '');
  }
  return [base, pack].filter(Boolean).join('-');
};

export const catalogDetailPrefix = (itemType, fallback = '/products') => {
  const type = String(itemType || '')
    .trim()
    .toLowerCase();
  if (type === 'medicine') return '/medicines';
  if (type === 'product') return '/products';
  return fallback === '/medicines' ? '/medicines' : '/products';
};

export const catalogDetailPath = (name, variant, { itemType, fallbackPrefix, suffix } = {}) => {
  let slug = catalogSlug(name, variant);
  if (!slug) return '';
  if (suffix) slug = `${slug}-${suffix}`;
  return `${catalogDetailPrefix(itemType, fallbackPrefix)}/${slug}`;
};

export const catalogRequestParts = (pathname) => {
  const path = String(pathname || '').split('?')[0];
  const match = path.match(/^\/(products|medicines|product|medicine)\/([^/]+)$/);
  if (!match) return null;
  const alias = match[1] === 'product' || match[1] === 'medicine';
  const prefix = match[1] === 'medicines' || match[1] === 'medicine' ? '/medicines' : '/products';
  return { prefix, key: match[2], alias };
};
