const toNumber = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const isPrescriptionRequired = (item) => {
  if (!item || typeof item !== 'object') return false;
  const raw =
    item.prescription_required ??
    item.variant?.prescription_required ??
    item.product?.prescription_required;
  return raw === true || raw === 1 || raw === '1' || raw === 'true';
};

export const getProductStockQty = (item) => {
  if (!item || typeof item !== 'object') return null;
  // Wishlist / catalog often send `stock`; product detail often sends `quantity`.
  const candidates = [
    item.stock,
    item.stock_quantity,
    item.available_quantity,
    item.quantity,
    item.in_stock,
    item.variant?.stock,
    item.variant?.stock_quantity,
    item.variant?.available_quantity,
    item.variant?.quantity,
  ];
  for (const value of candidates) {
    // Skip boolean availability flags — those are handled in isProductOutOfStock.
    if (typeof value === 'boolean') continue;
    const n = toNumber(value);
    if (n !== null) return n;
  }
  return null;
};

/**
 * Stock implied by the backend cart-line warning (GET /cart/).
 * Doctor-prescribed lines are created with the full prescribed quantity even when
 * stock is lower, and the backend then attaches a warning such as
 * "Only 22 items of <name> are available." or "<name> is currently out of stock."
 * Returns the available units, 0 when out of stock, or null when there is no stock warning.
 */
export const getCartWarningStockQty = (item) => {
  const warning = item?.warning;
  if (!warning || typeof warning !== 'object') return null;
  const explicit = toNumber(
    Array.isArray(warning.available_quantity) ? warning.available_quantity[0] : warning.available_quantity,
  );
  if (explicit !== null) return Math.max(0, explicit);
  const message = String(warning.message || '');
  const only = message.match(/only\s+(\d+)\s+items?\b/i);
  if (only) return Number(only[1]);
  if (/out of stock/i.test(message)) return 0;
  return null;
};

export const getCartInventoryQty = (item) => {
  if (!item || typeof item !== 'object') return null;
  const flagged =
    item.out_of_stock ??
    item.is_out_of_stock ??
    item.variant?.out_of_stock ??
    item.in_stock === false;
  if (flagged === true || flagged === 1 || flagged === 'true') return 0;
  // `quantity` on a cart line is how many are in the cart, not how many the store can sell.
  const fromFields =
    toNumber(item.stock) ??
    toNumber(item.stock_quantity) ??
    toNumber(item.available_quantity) ??
    toNumber(item.variant?.stock) ??
    toNumber(item.variant?.stock_quantity) ??
    toNumber(item.variant?.available_quantity) ??
    toNumber(item.product?.stock) ??
    toNumber(item.product?.stock_quantity) ??
    toNumber(item.product?.available_quantity);
  if (fromFields !== null) return fromFields;
  const fromWarning = getCartWarningStockQty(item);
  if (fromWarning !== null) return fromWarning;
  if (item.variant && (item.cart_item_id || item.id)) {
    return toNumber(item.variant.quantity);
  }
  return null;
};

export const LOW_STOCK_THRESHOLD = 5;

const formatLowStockMessage = (qty) =>
  qty === 1 ? 'Hurry! Only 1 item left' : `Selling fast! Only ${qty} items left`;

/** quantity > 0 and at or below the low-stock threshold */
export const isProductLowStock = (item) => {
  const stockQty = getProductStockQty(item);
  if (stockQty === null || stockQty <= 0) return false;
  return stockQty <= LOW_STOCK_THRESHOLD;
};

export const getProductStockDisplay = (item) => {
  const qty = getProductStockQty(item);
  if (qty === null || qty <= 0) {
    return { qty, tone: 'out_of_stock', label: 'Out of stock' };
  }
  if (qty <= LOW_STOCK_THRESHOLD) {
    return { qty, tone: 'low_stock', label: formatLowStockMessage(qty) };
  }
  return { qty, tone: 'in_stock', label: 'In stock' };
};

export const isProductOutOfStock = (item) => {
  if (!item || typeof item !== 'object') return true;
  if (
    item.out_of_stock === true ||
    item.is_out_of_stock === true ||
    item.in_stock === false ||
    item.is_available === false ||
    item.available === false
  ) {
    return true;
  }
  const stockQty = getProductStockQty(item);
  if (stockQty === null) return true;
  return stockQty <= 0;
};

/** Shared low-stock message for listing cards and product details. */
export const getLowStockMessage = (item) => {
  if (!isProductLowStock(item) || isProductOutOfStock(item)) return '';
  return formatLowStockMessage(getProductStockQty(item));
};

/** Cart quantity is higher than the units the store can sell. */
export const cartLineExceedsStock = (item) => {
  const qty = Math.max(0, Number(item?.quantity) || 0);
  if (qty <= 0) return false;
  const stock = getCartInventoryQty(item);
  return stock != null && qty > stock;
};

export const getAddQtyBlockMessage = (item, nextQty, options = {}) => {
  if (nextQty <= 0) return null;
  // A lower quantity, including removing the line, is always allowed.
  // Stock only blocks adding more units or checking out the current quantity.
  const currentQty = Number(options.currentQty);
  if (Number.isFinite(currentQty) && nextQty <= currentQty) return null;
  if (options.cartLine) {
    const stock = getCartInventoryQty(item);
    if (item?._isOutOfStock || stock === 0) return 'This product is not available';
    if (stock == null) return null;
    if (nextQty > stock) {
      return stock === 1 ? 'Only 1 item available.' : `Only ${stock} items available.`;
    }
    return null;
  }
  if (isProductOutOfStock(item)) return 'This product is not available';
  const stockQty = getProductStockQty(item);
  if (stockQty === null || stockQty <= 0) return 'This product is not available';
  if (nextQty > stockQty) {
    return stockQty === 1 ? 'Only 1 item available.' : `Only ${stockQty} items available.`;
  }
  return null;
};

export const formatOrderStockError = (message) => {
  const text = String(message || '').trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  if (
    lower.includes('out of stock') ||
    lower.includes('out_of_stock') ||
    lower.includes('insufficient stock') ||
    lower.includes('not available') ||
    lower.includes('no stock')
  ) {
    return text;
  }
  return null;
};

/** True when an item carries any stock signal (quantity or availability flag). */
export const hasStockInfo = (item) => {
  if (!item || typeof item !== 'object') return false;
  if (getProductStockQty(item) !== null) return true;
  return ['in_stock', 'is_available', 'available', 'out_of_stock', 'is_out_of_stock'].some(
    (key) => item[key] !== undefined && item[key] !== null,
  );
};
