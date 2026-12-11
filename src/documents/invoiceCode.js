const textOf = (value) => {
  const text = value == null ? '' : String(value).trim();
  if (!text || text === 'null' || text === 'undefined') return '';
  return text;
};

const CODE_KEYS = new Set([
  'invoice_code',
  'invoice_no',
  'invoice_number',
  'invoicecode',
  'invoiceno',
  'receipt_no',
  'receipt_number',
  'bill_no',
  'bill_number',
  'document_no',
  'document_number',
  'unicommerce_invoice_code',
  'unicommerce_invoice_number',
  'receipt',
  'invoice_id',
  'razorpay_invoice_id',
]);

const keyName = (key) => String(key || '').toLowerCase().replace(/[\s-]/g, '_');

/** A purchase id, payment id, or order id is not an invoice code. */
const looksLikeCode = (text) => {
  if (!text || text.length > 48) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return false;
  if (/^(pay|order|rfnd|sub|plink)_/i.test(text)) return false;
  if (/^\d{10,13}$/.test(text)) return false;
  return true;
};

const walk = (node, depth) => {
  if (!node || typeof node !== 'object' || depth > 4) return '';
  if (Array.isArray(node)) {
    for (const item of node.slice(0, 6)) {
      const found = walk(item, depth + 1);
      if (found) return found;
    }
    return '';
  }
  if (typeof node.invoice === 'string') {
    const direct = textOf(node.invoice);
    if (looksLikeCode(direct) && !/^invoice$/i.test(direct)) return direct;
  }
  for (const key of Object.keys(node)) {
    if (!CODE_KEYS.has(keyName(key))) continue;
    const text = textOf(node[key]);
    if (looksLikeCode(text)) return text;
  }
  for (const value of Object.values(node)) {
    if (!value || typeof value !== 'object') continue;
    const found = walk(value, depth + 1);
    if (found) return found;
  }
  return '';
};

/** Invoice code the API sent, including a nested purchase, checkout, or fee quote. */
export const readInvoiceCode = (...sources) => {
  for (const source of sources) {
    const found = walk(source, 0);
    if (found) return found;
  }
  return '';
};
