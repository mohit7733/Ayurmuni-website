import { PRODUCT_DETAIL_COPY } from '../content/productDetail';

/** API typo: `delivery_expection`; also accept `delivery_expectation`. */
export const readDeliveryExpectationRaw = (product) => {
  if (!product || typeof product !== 'object') return '';
  return (
    product.delivery_expectation ??
    product.delivery_expection ??
    product.delivery_expectation_text ??
    ''
  );
};

/**
 * Split CMS copy into a lead sentence and an optional emphasis line
 * (e.g. "…slots." + "Delivery in 24 hours in NCR…").
 */
export const parseDeliveryExpectation = (raw) => {
  const text = String(raw ?? '').trim();
  if (!text) return null;

  const match = text.match(/^(.+?[.!?])\s+(.+)$/);
  if (match) {
    const lead = match[1].trim();
    const strong = match[2].trim();
    if (lead && strong) return { lead, strong };
  }

  return { lead: text, strong: '' };
};

export const productDeliveryMessage = (product, copy = PRODUCT_DETAIL_COPY) => {
  const parsed = parseDeliveryExpectation(readDeliveryExpectationRaw(product));
  if (parsed) return parsed;

  return {
    lead: copy.deliveryLead,
    strong: copy.deliveryStrong,
  };
};