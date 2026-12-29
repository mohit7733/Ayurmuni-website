import { buildCanonicalUrl, canonicalOrigin } from './canonical.js';
import { normalizePathname } from './spaRoutes.js';
import { apiBaseUrl, readCatalogProduct } from './httpStatus.js';
import { pageDescription } from './pageDescriptions.js';
import { catalogPackSize, catalogPageTitle, pageTitle } from './pageTitles.js';
import { buildStructuredData, injectStructuredData } from './structuredData.js';
import { contentIdForKey } from './contentIndex.js';

export const SHARE_IMAGE_PATH = '/images/og-share.png';

const FETCH_TIMEOUT_MS = 2500;

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const textOf = (value) => (typeof value === 'string' ? value.trim() : '');

const formatRupee = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || Math.round(Math.abs(n) * 100) === 0) return '';
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};

const doctorPathId = (pathname) => {
  const match = normalizePathname(pathname).match(/^\/consult\/doctors\/([^/]+)$/);
  return match ? match[1] : '';
};

const catalogKind = (pathname) => {
  const path = normalizePathname(pathname);
  if (/^\/products\/[^/]+$/.test(path)) return 'product';
  if (/^\/medicines\/[^/]+$/.test(path)) return 'medicine';
  return '';
};

const variantOf = (product, variantId) => {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const id = String(variantId ?? '').trim();
  return (
    variants.find((item) => String(item?.id ?? '') === id || String(item?.variant_id ?? '') === id) ||
    variants.find((item) => item?.is_default) ||
    variants[0] ||
    null
  );
};

const productImage = (variant) => {
  const cover = textOf(variant?.cover_image?.media_url || variant?.image_url || variant?.media_url);
  if (cover) return cover;
  const media = Array.isArray(variant?.media) ? variant.media : [];
  const image = media.find(
    (item) => textOf(item?.media_url) && String(item?.media_type || 'image').toLowerCase() === 'image',
  );
  return textOf(image?.media_url);
};

const packLabel = (variant) => {
  const size = [variant?.size, variant?.weightage].filter((part) => String(part ?? '').trim()).join(' ');
  const state = textOf(variant?.physical_state);
  return [size, state].filter(Boolean).join(' ').trim();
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

const readDoctor = (body, doctorId) => {
  if (!body || body.success === false) return null;
  const data = body.data ?? body;
  const doctor = Array.isArray(data?.results)
    ? data.results[0]
    : Array.isArray(data)
      ? data[0]
      : data;
  if (!doctor || typeof doctor !== 'object') return null;
  const id = String(doctor.doctor_id ?? doctor.id ?? doctor.doctorId ?? '').trim();
  if (doctorId && id && id !== String(doctorId)) return null;
  if (!(doctor.full_name || doctor.name || doctor.first_name)) return null;
  return doctor;
};

const doctorName = (doctor) => {
  const raw = textOf(doctor?.full_name || doctor?.name || [doctor?.first_name, doctor?.last_name].filter(Boolean).join(' '));
  if (!raw) return '';
  return /^dr\.?\s/i.test(raw) ? raw : `Dr. ${raw}`;
};

export const catalogDocument = (body, variantId, kind = 'product') => {
  const product = readCatalogProduct(body);
  if (!product) return null;
  const variant = variantOf(product, variantId);
  const name = textOf(product.name || product.product_name || variant?.title);
  if (!name) return null;
  const pack = packLabel(variant);
  const price = formatRupee(variant?.selling_price ?? variant?.price ?? product.selling_price);
  const shortDescription = textOf(product.short_description);
  const description = shortDescription || textOf(product.full_description || product.description);
  const heading = pack ? `${name} ${pack}` : name;
  return {
    kind,
    title: catalogPageTitle({
      name,
      pack: catalogPackSize(variant),
      brand: textOf(product.brand_name),
    }),
    description: description || `${name} on Ayurmuni`,
    heading,
    price,
    text: description,
    shareTitle: name,
    image: productImage(variant),
  };
};

export const doctorDocument = (doctor) => {
  const name = doctorName(doctor);
  if (!name) return null;
  const qualification = textOf(doctor?.qualification || doctor?.designation || doctor?.degree);
  const bio = textOf(doctor?.bio || doctor?.about || doctor?.description || doctor?.specialized_bio);
  const fee = formatRupee(doctor?.consultation_fee ?? doctor?.consult_fee);
  return {
    kind: 'doctor',
    title: `${name}${qualification ? `, ${qualification}` : ''} | Ayurmuni`,
    description: bio || `${name} on Ayurmuni`,
    heading: name,
    price: fee,
    text: [qualification, bio].filter(Boolean).join('. '),
    shareTitle: name,
  };
};

export async function loadDocumentContent(pathname, { apiBase, fetchImpl = fetch, body, variantId } = {}) {
  const kind = catalogKind(pathname);
  if (kind) {
    const id = String(variantId || '').trim() || normalizePathname(pathname).split('/').pop();
    const payload =
      body ||
      (await fetchJson(
        `${apiBaseUrl(apiBase)}customers/products/?variant_id=${encodeURIComponent(id)}`,
        { fetchImpl },
      ));
    return catalogDocument(payload, id, kind);
  }

  const doctorKey = doctorPathId(pathname);
  if (!doctorKey) return null;
  const doctorId = await contentIdForKey('doctor', doctorKey, { apiBase, fetchImpl });
  const payload = await fetchJson(
    `${apiBaseUrl(apiBase)}customers/doctors/?id=${encodeURIComponent(doctorId)}`,
    { fetchImpl },
  );
  return doctorDocument(readDoctor(payload, doctorId));
}

const articleHtml = (doc) => {
  const parts = [
    `<article id="seo-document">`,
    `<h1>${escapeHtml(doc.heading)}</h1>`,
  ];
  if (doc.price) parts.push(`<p>${escapeHtml(doc.price)}</p>`);
  if (doc.text) parts.push(`<p>${escapeHtml(doc.text)}</p>`);
  parts.push('</article>');
  return parts.join('');
};

const META_DESCRIPTION_RE = /<meta\s+name=["']description["'][\s\S]*?>/i;

/** Put the browser title into the document head. */
export const injectDocumentTitle = (html, title) => {
  const content = escapeHtml(title);
  if (!content) return String(html || '');
  const source = String(html || '');
  if (/<title>[\s\S]*?<\/title>/i.test(source)) {
    return source.replace(/<title>[\s\S]*?<\/title>/i, `<title>${content}</title>`);
  }
  if (/<\/head>/i.test(source)) return source.replace(/<\/head>/i, `    <title>${content}</title>\n  </head>`);
  return `<title>${content}</title>${source}`;
};

/** Put one meta description into the document head. */
export const injectMetaDescription = (html, description) => {
  const content = escapeHtml(description);
  if (!content) return String(html || '');
  const tag = `<meta name="description" content="${content}" />`;
  const source = String(html || '');
  if (META_DESCRIPTION_RE.test(source)) return source.replace(META_DESCRIPTION_RE, tag);
  if (/<\/head>/i.test(source)) return source.replace(/<\/head>/i, `    ${tag}\n  </head>`);
  return `${tag}${source}`;
};

/** Put the page title, description, heading, price, and main text into the first HTML. */
export const injectDocumentContent = (html, doc) => {
  if (!doc?.heading) return String(html || '');
  let next = String(html || '');
  const title = escapeHtml(doc.title || `${doc.heading} | Ayurmuni`);
  const article = articleHtml(doc);

  if (/<title>[\s\S]*?<\/title>/i.test(next)) {
    next = next.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  } else if (/<\/head>/i.test(next)) {
    next = next.replace(/<\/head>/i, `    <title>${title}</title>\n  </head>`);
  }

  next = injectMetaDescription(next, doc.description || doc.text || doc.heading);

  if (/<div id="root"><\/div>/i.test(next)) {
    next = next.replace(/<div id="root"><\/div>/i, `<div id="root">${article}</div>`);
  } else if (/<div id="root">\s*<\/div>/i.test(next)) {
    next = next.replace(/<div id="root">\s*<\/div>/i, `<div id="root">${article}</div>`);
  }

  if (/<noscript>[\s\S]*?Ayurmuni needs JavaScript[\s\S]*?<\/noscript>/i.test(next)) {
    next = next.replace(
      /<noscript>[\s\S]*?Ayurmuni needs JavaScript[\s\S]*?<\/noscript>/i,
      `<noscript>${article}</noscript>`,
    );
  }

  return next;
};

const decodeHtml = (value) =>
  String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const absoluteAssetUrl = (origin, value) => {
  const src = textOf(value);
  if (!src) return '';
  if (/^https?:\/\//i.test(src)) return src;
  if (src.startsWith('//')) return `https:${src}`;
  const base = canonicalOrigin(origin).replace(/\/+$/, '');
  return src.startsWith('/') ? `${base}${src}` : `${base}/${src}`;
};

const readTagContent = (html, pattern) => {
  const match = String(html || '').match(pattern);
  return match ? decodeHtml(match[1]).trim() : '';
};

const upsertMeta = (html, attribute, key, content) => {
  const value = escapeHtml(content);
  if (!value) return String(html || '');
  const tag = `<meta ${attribute}="${key}" content="${value}" />`;
  const pattern = new RegExp(`<meta\\s+[^>]*${attribute}=["']${key}["'][^>]*>`, 'i');
  const source = String(html || '');
  if (pattern.test(source)) return source.replace(pattern, tag);
  if (/<\/head>/i.test(source)) return source.replace(/<\/head>/i, `    ${tag}\n  </head>`);
  return `${tag}${source}`;
};

/** Put share preview tags into the HTML the server sends. */
export const injectSharePreview = (html, { pathname, origin, doc } = {}) => {
  const title =
    textOf(doc?.shareTitle) ||
    readTagContent(html, /<title>([\s\S]*?)<\/title>/i) ||
    'Ayurmuni';
  const description =
    textOf(doc?.description) ||
    pageDescription(pathname) ||
    readTagContent(html, /<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i) ||
    readTagContent(html, /<meta\s+name=["']description["'][\s\S]*?content=["']([^"']*)["']/i);
  const image = absoluteAssetUrl(origin, doc?.image) || absoluteAssetUrl(origin, SHARE_IMAGE_PATH);
  const url = buildCanonicalUrl({ origin, pathname });
  let next = String(html || '');
  next = upsertMeta(next, 'property', 'og:title', title);
  next = upsertMeta(next, 'property', 'og:description', description);
  next = upsertMeta(next, 'property', 'og:image', image);
  next = upsertMeta(next, 'property', 'og:url', url);
  next = upsertMeta(next, 'property', 'og:type', doc?.kind === 'product' || doc?.kind === 'medicine' ? 'product' : 'website');
  next = upsertMeta(next, 'name', 'twitter:card', 'summary_large_image');
  next = upsertMeta(next, 'name', 'twitter:title', title);
  next = upsertMeta(next, 'name', 'twitter:description', description);
  next = upsertMeta(next, 'name', 'twitter:image', image);
  return next;
};

export async function injectLiveDocumentContent(html, pathname, options = {}) {
  try {
    let next = String(html || '');
    const doc = await loadDocumentContent(pathname, options);
    if (doc) next = injectDocumentContent(next, doc);
    else {
      next = injectDocumentTitle(next, pageTitle(pathname));
      next = injectMetaDescription(next, pageDescription(pathname));
    }
    next = injectSharePreview(next, { pathname, origin: options.origin, doc });
    const schema = await buildStructuredData(pathname, options);
    return injectStructuredData(next, schema);
  } catch {
    return String(html || '');
  }
};
