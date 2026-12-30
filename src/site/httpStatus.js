import { classifySpaPath } from './spaRoutes.js';
import { resolveCatalogRequest } from './catalogIndex.js';
import { isCatalogId } from './catalogSlug.js';
import { contentRedirect } from './contentIndex.js';
import { isPatientFaqAliasPath } from './canonical.js';

export const DEFAULT_API_BASE = 'https://ayurmuni.aimantra.info/';

const INACTIVE_STATUS = new Set([
  'deleted',
  'inactive',
  'disabled',
  'archived',
  'unpublished',
  'removed',
]);

const isFalseFlag = (value) =>
  value === false || value === 0 || value === '0' || value === 'false';

const isRecordInactive = (node) => {
  if (!node || typeof node !== 'object') return false;
  if (node.is_deleted === true || node.deleted === true || node.deleted_at) return true;
  const active = node.is_active ?? node.active ?? node.is_published ?? node.is_visible ?? node.visible;
  if (isFalseFlag(active)) return true;
  const status = String(node.status || node.product_status || node.variant_status || '')
    .trim()
    .toLowerCase();
  return INACTIVE_STATUS.has(status);
};

const catalogMessage = (body) =>
  String(
    body?.message ||
      body?.detail ||
      body?.error?.message ||
      body?.error?.code ||
      '',
  ).toLowerCase();

const readCatalogProductFromBody = (body) => {
  if (!body || body.success === false) return null;
  const raw = body.data ?? body;
  const product = Array.isArray(raw)
    ? raw[0]
    : Array.isArray(raw?.results)
      ? raw.results[0]
      : raw;
  if (!product || typeof product !== 'object' || product.success === false) return null;
  if (!(product.id || product.variant_id || product.name || product.product_name || product.variants)) {
    return null;
  }
  return product;
};

/** True when the catalog response means this product URL should 404. */
export const isRemovedCatalogVariant = (httpStatus, body, variantId) => {
  const status = Number(httpStatus);
  if (!Number.isFinite(status) || status <= 0) return false;
  if (status >= 500) return false;
  if (status === 400 || status === 404 || status === 410) return true;

  if (body?.success === false || status >= 400) {
    if (status === 401 || status === 403) return false;
    const msg = catalogMessage(body);
    if (
      msg.includes('not found') ||
      msg.includes('does not exist') ||
      msg.includes('invalid variant') ||
      msg.includes('no product') ||
      msg.includes('not available') ||
      msg.includes('no longer') ||
      msg.includes('inactive') ||
      msg.includes('removed')
    ) {
      return true;
    }
    return status >= 400;
  }

  const product = readCatalogProductFromBody(body);
  if (!product) return true;
  if (isRecordInactive(product) || isRecordInactive(product.product)) return true;

  const id = String(variantId ?? '').trim();
  const variants = Array.isArray(product.variants) ? product.variants : null;
  if (!variants) return false;
  const match = variants.find(
    (variant) => String(variant?.id ?? '') === id || String(variant?.variant_id ?? '') === id,
  );
  // The detail page falls back to the default variant when the id is absent, so
  // only a matching unpublished variant counts as removed.
  if (!match) return false;
  return isRecordInactive(match);
};

export const apiBaseUrl = (value) => {
  const raw = String(value || DEFAULT_API_BASE).trim() || DEFAULT_API_BASE;
  return raw.endsWith('/') ? raw : `${raw}/`;
};

export const catalogVariantUrl = (apiBase, variantId) =>
  `${apiBaseUrl(apiBase)}customers/products/?variant_id=${encodeURIComponent(String(variantId))}`;

export async function lookupCatalogVariant(variantId, { apiBase, fetchImpl = fetch, timeoutMs = 2500 } = {}) {
  const id = String(variantId ?? '').trim();
  if (!id) return { missing: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(catalogVariantUrl(apiBase, id), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return {
      missing: isRemovedCatalogVariant(response.status, body, id),
      status: response.status,
      body,
    };
  } catch {
    // Fail open: an API outage must not 404 live product pages.
    return { missing: false, unavailable: true };
  } finally {
    clearTimeout(timer);
  }
}

export const readCatalogProduct = (body) => readCatalogProductFromBody(body);

/**
 * Decide the HTTP status for a document request.
 * Unknown pages and removed products are 404; everything else stays 200.
 */
export async function resolveDocumentStatus(pathname, options = {}) {
  if (isPatientFaqAliasPath(pathname)) {
    return { status: 301, kind: 'spa', location: '/assessment-prakriti' };
  }
  const classified = classifySpaPath(pathname);
  if (classified.kind === 'spa') {
    const location = await contentRedirect(pathname, options);
    if (location) return { status: 301, kind: 'spa', location };
  }
  if (classified.kind === 'asset' || classified.kind === 'spa') {
    return { status: 200, kind: classified.kind };
  }
  if (classified.kind === 'missing') {
    return { status: 404, kind: 'missing' };
  }
  const resolved = await resolveCatalogRequest(pathname, options);
  if (resolved.redirect) {
    return {
      status: 301,
      kind: 'product',
      location: resolved.redirect,
      variantId: resolved.variantId,
    };
  }
  if (resolved.missing || (!resolved.variantId && !isCatalogId(classified.variantId))) {
    return { status: 404, kind: 'product', variantId: classified.variantId };
  }
  const variantId = resolved.variantId || classified.variantId;
  const lookup = await lookupCatalogVariant(variantId, options);
  if (lookup.missing) return { status: 404, kind: 'product', variantId };
  return {
    status: 200,
    kind: 'product',
    variantId,
    body: lookup.body,
  };
}

export const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex" />
    <title>Page not found | Ayurmuni</title>
  </head>
  <body>
    <h1>Page not found</h1>
    <p>The page you are looking for does not exist or may have been moved.</p>
    <p><a href="/">Go to home</a></p>
  </body>
</html>
`;
