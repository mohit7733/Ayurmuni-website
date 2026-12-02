const textOf = (value) => {
  const text = value == null ? '' : String(value).trim();
  if (!text || text === 'null' || text === 'undefined') return '';
  return text;
};

const CODE_KEYS = ['invoice_code', 'invoice_no', 'invoice_number'];
const NESTS = ['purchase', 'checkout', 'payment', 'fees', 'summary', 'order', 'info'];

const fromRecord = (record) => {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return '';
  for (const key of CODE_KEYS) {
    const text = textOf(record[key]);
    if (text) return text;
  }
  return '';
};

/** Invoice code the API sent, including a nested purchase or checkout block. */
export const readInvoiceCode = (...sources) => {
  for (const source of sources) {
    const direct = fromRecord(source);
    if (direct) return direct;
    if (!source || typeof source !== 'object') continue;
    for (const nest of NESTS) {
      const nested = fromRecord(source[nest]);
      if (nested) return nested;
    }
  }
  return '';
};
