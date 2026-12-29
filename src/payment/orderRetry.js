// Prepaid place-order retries, ported from the app's useProductOnlinePayment / productStockUtils.

const lineId = (item) => String(item?.cart_item_id || item?.id || '').trim();

const compact = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

const lineLabel = (item) =>
  compact(
    [
      item?.name,
      item?.product_name,
      item?.variant_title,
      item?.title,
      item?.variant?.variant_title,
      item?.variant?.title,
      item?.variant?.product_name,
      item?.variant?.name,
      item?.variant?.product?.name,
    ]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(' '),
  );

const errorText = (response) =>
  [response?.message, response?.data?.message, response?.data?.detail]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ');

const quotedNames = (text) => {
  const names = [...text.matchAll(/['"“”]([^'"“”]+)['"“”]/g)].map((match) => match[1].trim()).filter(Boolean);
  if (names.length) return names;
  const plain = String(text.match(/insufficient stock for\s+(.+?)\s+only\s+\d+/i)?.[1] || '')
    .replace(/[.]+$/g, '')
    .trim();
  return plain ? [plain] : [];
};

/**
 * Cart item ids that place-order rejected as unavailable, either by index
 * (`errors.cart_item_ids`) or by name ("Insufficient stock for 'Product'").
 */
export const cartItemsLeftOutForStock = (response, lines = []) => {
  const ids = lines.map(lineId);
  const errors = response?.errors?.cart_item_ids ?? response?.data?.errors?.cart_item_ids;
  if (errors && typeof errors === 'object' && !Array.isArray(errors)) {
    const indexed = Object.keys(errors)
      .map(Number)
      .filter((index) => Number.isInteger(index) && index >= 0 && index < ids.length)
      .map((index) => ids[index])
      .filter(Boolean);
    if (indexed.length) return [...new Set(indexed)];
  }

  const text = errorText(response);
  if (!/insufficient stock|out of stock|not available/i.test(text)) return [];

  const availableMatch = text.match(/only\s+(\d+)\s+item/i);
  const available = availableMatch ? Number(availableMatch[1]) : NaN;
  const isPrescribed = (item) => String(item?.source || '') === 'prescribed';
  const prescribedInStock = (item) => {
    if (!isPrescribed(item)) return false;
    const qty = Number(item.quantity) || 0;
    return !Number.isFinite(available) || (qty > 0 && qty <= available);
  };

  const needles = quotedNames(text).map(compact).filter((name) => name.length >= 8);
  const named = lines
    .filter((item) => !prescribedInStock(item) && needles.some((needle) => lineLabel(item).includes(needle)))
    .map(lineId)
    .filter(Boolean);
  if (named.length) return [...new Set(named)];

  if (Number.isFinite(available)) {
    const over = lines.filter((item) => !isPrescribed(item) && Number(item.quantity) > available);
    if (over.length === 1 && lineId(over[0])) return [lineId(over[0])];
  }
  return [];
};

const isCouponRejection = (response) => {
  const lower = String(response?.message || response?.data?.message || response?.data?.detail || '').toLowerCase();
  return (
    lower.includes('product not found') ||
    lower.includes('product_not_found') ||
    response?.status === 404 ||
    lower.includes('coupon') ||
    lower.includes('matching product') ||
    lower.includes('does not apply')
  );
};

/**
 * Place a prepaid order. Drops unavailable lines and retries, then retries once
 * without a rejected coupon. `send({ items, amount, couponCode })` performs the POST.
 * Resolves { result, items, amount, couponCode }.
 */
export async function placePrepaidOrderWithRetry({
  send,
  items,
  amount,
  couponCode = '',
  onItemsDropped,
  onCouponRejected,
}) {
  let active = items;
  let payable = amount;
  let result = await send({ items: active, amount: payable, couponCode });

  for (let attempt = 0; attempt < 4 && !result?.success; attempt += 1) {
    const rejected = cartItemsLeftOutForStock(result, active);
    if (!rejected.length) break;
    const removed = active.filter((item) => rejected.includes(lineId(item)));
    const kept = active.filter((item) => !rejected.includes(lineId(item)));
    if (!kept.length) break;
    const removedValue = removed.reduce(
      (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
      0,
    );
    active = kept;
    payable = Math.max(0, payable - removedValue);
    onItemsDropped?.(kept);
    result = await send({ items: active, amount: payable, couponCode });
  }

  let coupon = couponCode;
  if (!result?.success && coupon && isCouponRejection(result)) {
    coupon = '';
    onCouponRejected?.();
    result = await send({ items: active, amount: payable, couponCode: '' });
  }

  return { result, items: active, amount: payable, couponCode: coupon };
}
