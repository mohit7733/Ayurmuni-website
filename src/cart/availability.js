import { getProductByVariant } from '../services/productService';
import { getProductStockQty } from '../product/stock';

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

/** Product or variant the admin has unpublished or deleted. */
export const isRecordInactive = (node) => {
  if (!node || typeof node !== 'object') return false;
  if (node.is_deleted === true || node.deleted === true || node.deleted_at) return true;
  const active = node.is_active ?? node.active ?? node.is_published ?? node.is_visible ?? node.visible;
  if (isFalseFlag(active)) return true;
  const status = String(node.status || node.product_status || node.variant_status || '')
    .trim()
    .toLowerCase();
  return INACTIVE_STATUS.has(status);
};

/** Cart payload already says the product or variant is gone. */
export const isCartLineRemoved = (item) => {
  if (!item || typeof item !== 'object') return false;
  if (item._isRemoved === true) return true;
  if (item.variant === null) return true;
  if (item.is_deleted === true || item.deleted === true || item.deleted_at) return true;
  if (isFalseFlag(item.is_active) || isFalseFlag(item.active) || isFalseFlag(item.is_published)) {
    return true;
  }
  return [item.product, item.variant, item.variant?.product].some(isRecordInactive);
};

export const readCatalogProduct = (response) => {
  if (!response || response.success === false) return null;
  const raw = response.data ?? response;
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

/** True when the store still sells this variant. Unknown errors stay listed. */
export const isVariantListed = (response, variantId) => {
  if (!response || response.aborted || response.timeout) return true;
  if (response.success === false) {
    const status = Number(response.status);
    if (status === 404 || status === 410) return false;
    const msg = String(response.message || response.data?.message || response.data?.detail || '').toLowerCase();
    if (
      msg.includes('not found') ||
      msg.includes('does not exist') ||
      msg.includes('no product') ||
      msg.includes('not available') ||
      msg.includes('no longer') ||
      msg.includes('inactive') ||
      msg.includes('removed')
    ) {
      return false;
    }
    return true;
  }
  const product = readCatalogProduct(response);
  if (!product) return false;
  if (isRecordInactive(product) || isRecordInactive(product.product)) return false;
  const id = String(variantId ?? '').trim();
  const variants = Array.isArray(product.variants) ? product.variants : null;
  if (variants) {
    const match = variants.find(
      (variant) => String(variant?.id ?? '') === id || String(variant?.variant_id ?? '') === id,
    );
    if (!match) return false;
    return !isRecordInactive(match);
  }
  return true;
};

const catalogVariantNode = (product, variantId) => {
  const id = String(variantId ?? '').trim();
  const variants = Array.isArray(product?.variants) ? product.variants : null;
  if (!variants) return product;
  return (
    variants.find(
      (variant) => String(variant?.id ?? '') === id || String(variant?.variant_id ?? '') === id,
    ) || null
  );
};

/** Stock from a catalog product/variant payload. Cart-line quantity is ignored. */
export const readVariantStockQty = (response, variantId) => {
  if (!isVariantListed(response, variantId)) return 0;
  if (!response || response.aborted || response.timeout || response.success === false) return null;
  const product = readCatalogProduct(response);
  if (!product) return null;
  const node = catalogVariantNode(product, variantId) || product;
  return getProductStockQty({
    stock: node?.stock,
    stock_quantity: node?.stock_quantity,
    available_quantity: node?.available_quantity,
    quantity: node?.quantity,
    in_stock: node?.in_stock,
    variant: node?.variant,
  });
};

/** Removed flags and live stock for cart variants. Network failures leave stock unknown. */
export const inspectCartVariants = async (variantIds) => {
  const ids = [...new Set((variantIds || []).map((id) => String(id ?? '').trim()).filter(Boolean))];
  const removedIds = [];
  const stockById = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        const response = await getProductByVariant(id);
        if (!isVariantListed(response, id)) {
          removedIds.push(id);
          stockById[id] = 0;
          return;
        }
        const stock = readVariantStockQty(response, id);
        if (stock != null) stockById[id] = stock;
      } catch {
        /* keep the cart line; stock stays unknown */
      }
    }),
  );
  return { removedIds, stockById };
};

/** Out of stock, removed, or unpublished lines cannot be checked out. */
export const withoutBlockedCheckoutItems = (items, removedVariantIds = []) => {
  const gone = new Set((removedVariantIds || []).map((id) => String(id)));
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!item || item._isOutOfStock || item._isRemoved || isCartLineRemoved(item)) return false;
    const variantId = String(item.variant_id || '');
    return !variantId || !gone.has(variantId);
  });
};

/** Variant ids the catalog no longer sells. Network failures are left alone. */
export const findRemovedVariantIds = async (variantIds) => {
  const { removedIds } = await inspectCartVariants(variantIds);
  return removedIds;
};
