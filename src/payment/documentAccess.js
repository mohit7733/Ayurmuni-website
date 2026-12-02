/**
 * Invoice and receipt visibility from payment fields the APIs already return.
 *
 * Missing backend data (left as-is; the UI does not invent a file):
 * - Consultations, diet plans, and care plans have no receipt_url / payment_receipt_url.
 *   Download receipt is shown only when a payment row includes one of those URLs.
 * - Those same payloads have no invoice_url. The invoice button keeps the existing
 *   client PDF once the payment status allows it.
 * - Product orders: payment history uses GET order/{id}/invoice/ (url / invoice_url
 *   on that response). The order page keeps the existing client invoice PDF.
 * - packages/my/ often sends plan status (active, expired) and paid_price, not
 *   payment_status. Diet plans often send is_purchased, not payment_status.
 *   Consultation lists often send only a consultation id. When the payment status
 *   field is absent, those purchase signals decide. An explicit pending, processing,
 *   or failed status always wins.
 */

const RECEIPT_URL_KEYS = ['receipt_url', 'payment_receipt_url', 'receipt_pdf_url', 'receipt_file_url'];
const INVOICE_URL_KEYS = ['invoice_url', 'invoice_pdf_url', 'invoice_file_url'];

const firstText = (...values) => {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text && text !== 'null' && text !== 'undefined') return text;
  }
  return '';
};

const asRecord = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : null;

const amountOf = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const urlOf = (record, keys) => {
  if (!record) return '';
  return firstText(...keys.map((key) => record[key]));
};

/** Map one API status string onto the visibility table. Blank stays blank. */
export const classifyPaymentStatus = (value) => {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!raw) return '';
  if (/partial/.test(raw) && /refund/.test(raw)) return 'partially_refunded';
  if (/partial/.test(raw)) return 'partially_paid';
  if (/refund/.test(raw)) return 'refunded';
  if (/fail|declin|reject/.test(raw)) return 'failed';
  if (/process/.test(raw)) return 'processing';
  if (/pend|initiat|created|unpaid|await|attempt/.test(raw)) return 'pending';
  if (/cancel/.test(raw)) return 'cancelled';
  if (/paid|success|capture|settled|complete/.test(raw)) return 'paid';
  return 'unknown';
};

const STATUS_LABEL = {
  paid: 'Paid',
  pending: 'Pending',
  processing: 'Processing',
  failed: 'Failed',
  partially_paid: 'Partially paid',
  refunded: 'Refunded',
  partially_refunded: 'Partially refunded',
  cancelled: 'Cancelled',
};

export const paymentStatusLabel = (bucket, raw) => {
  if (STATUS_LABEL[bucket]) return STATUS_LABEL[bucket];
  const text = String(raw || '').trim();
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1).replace(/_/g, ' ');
};

const paymentStatusRaw = (source, kind) => {
  const raw = asRecord(source?.raw) || asRecord(source?.rawData);
  const appointment = asRecord(source?.appointment) || asRecord(raw?.appointment);
  const payment = asRecord(source?.payment) || asRecord(raw?.payment) || asRecord(appointment?.payment);
  const purchase = asRecord(source?.purchase);
  const consultationPayment = asRecord(source?.consultation_payment);
  const orderPayment = asRecord(source?.order_payment);
  const fromPaymentFields = firstText(
    source?.payment_status,
    raw?.payment_status,
    appointment?.payment_status,
    payment?.payment_status,
    payment?.status,
    purchase?.payment_status,
    purchase?.status,
    consultationPayment?.payment_status,
    consultationPayment?.status,
    orderPayment?.payment_status,
    orderPayment?.status,
    source?.is_paid === false || raw?.is_paid === false || appointment?.is_paid === false ? 'unpaid' : '',
  );
  if (fromPaymentFields) return fromPaymentFields;
  if (kind === 'transaction') return firstText(source?.status);
  return '';
};

const listOf = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);

const paymentRecords = (source) => {
  const payment = source?.payment;
  const groups = [
    listOf(source?.payments),
    listOf(source?.payment_attempts),
    listOf(source?.transactions),
    listOf(source?.successful_payments),
    listOf(payment),
    listOf(payment?.history),
    listOf(source?.payment_history),
  ];
  const rows = groups.flat();
  const single = asRecord(payment);
  if (single && (single.id || single.payment_id || single.amount != null || single.status || single.payment_status)) {
    rows.push(single);
  }
  return rows;
};

const rowStatus = (row) => classifyPaymentStatus(firstText(row?.payment_status, row?.status, row?.event_type));

const SUCCESS_BUCKETS = new Set(['paid', 'refunded', 'partially_refunded', 'partially_paid']);

const priorPayment = (source, records) => {
  const paidAmount = amountOf(
    source?.paid_amount ?? source?.paid_price ?? source?.amount_paid ?? source?.refund_amount ?? source?.refunded_amount,
  );
  if (paidAmount != null && paidAmount > 0) return true;
  return records.some((row) => SUCCESS_BUCKETS.has(rowStatus(row)));
};

const purchaseSettled = (source, kind) => {
  const raw = asRecord(source?.raw) || asRecord(source?.rawData);
  const appointment = asRecord(source?.appointment) || asRecord(raw?.appointment);
  const paidFlag = source?.is_paid ?? raw?.is_paid ?? appointment?.is_paid;
  const purchasedFlag = source?.is_purchased ?? raw?.is_purchased;
  // Diet catalog `is_paid` means the plan has a price. It is not this user's purchase.
  if (kind === 'diet') {
    if (purchasedFlag === true || purchasedFlag === 1) return true;
    if (String(purchasedFlag || '').toLowerCase() === 'true') return true;
    const assignment = String(
      source?.patient_assignment_status || source?.assignment_status || source?.patient_diet_status || '',
    )
      .trim()
      .toLowerCase();
    return ['active', 'paused', 'completed', 'stopped', 'in_progress', 'started', 'ongoing'].includes(assignment);
  }
  if (paidFlag === true || purchasedFlag === true || purchasedFlag === 1) return true;
  if (String(purchasedFlag || '').toLowerCase() === 'true') return true;
  if (paidFlag === false) return false;
  if (kind === 'plan') {
    const life = String(source?.status || '').trim().toLowerCase();
    const paid = amountOf(source?.paid_price);
    if (life === 'pending' || life === 'failed' || life === 'processing') return false;
    if (['active', 'expired', 'exhausted', 'cancelled', 'canceled', 'refunded'].includes(life)) {
      return paid == null || paid > 0;
    }
  }
  if (kind === 'consultation') {
    return Boolean(firstText(source?.consultation_id, source?.consultationId));
  }
  if (kind === 'order') {
    const total = amountOf(source?.total_amount ?? source?.payable_amount);
    return total != null && total > 0;
  }
  return false;
};

const refundOf = (source) => {
  const refund = asRecord(source?.refund) || asRecord(source?.refund_request);
  const amount = amountOf(
    source?.refund_amount ?? source?.refunded_amount ?? refund?.amount ?? refund?.refund_amount,
  );
  const status = firstText(refund?.status, source?.refund_status, refund?.admin_status, refund?.gateway_status);
  const partial =
    classifyPaymentStatus(status) === 'partially_refunded' ||
    (amount != null &&
      amount > 0 &&
      amountOf(source?.total_amount ?? source?.paid_price ?? source?.amount) != null &&
      amount < amountOf(source?.total_amount ?? source?.paid_price ?? source?.amount));
  if (!status && !(amount > 0)) return null;
  return {
    amount: amount > 0 ? amount : null,
    status,
    partial: Boolean(partial),
    label: partial ? 'Partially refunded' : 'Refunded',
  };
};

/**
 * @param {object} source API payload for the purchase or payment
 * @param {{ kind?: 'order'|'consultation'|'diet'|'plan'|'transaction', settled?: boolean, amount?: number }} [options]
 */
export const resolveDocumentAccess = (source, options = {}) => {
  const kind = options.kind || '';
  const raw = paymentStatusRaw(source, kind);
  let bucket = classifyPaymentStatus(raw);
  if (kind === 'transaction' && String(source?.entry_type || '').toLowerCase() === 'credit') {
    if (!bucket || bucket === 'paid') bucket = 'refunded';
  }
  if (kind === 'plan' && !raw) {
    const life = classifyPaymentStatus(source?.status);
    if (['pending', 'failed', 'processing', 'refunded', 'partially_refunded', 'cancelled'].includes(life)) {
      bucket = life;
    }
  }

  const records = paymentRecords(source);
  const settled = options.settled === true || purchaseSettled(source, kind);
  const hadPayment = priorPayment(source, records) || settled;
  const amount =
    options.amount != null
      ? amountOf(options.amount)
      : amountOf(
          source?.total_amount ??
            source?.payable_amount ??
            source?.paid_price ??
            source?.amount ??
            source?.price,
        );
  const invoiceUrl = urlOf(source, INVOICE_URL_KEYS) || urlOf(asRecord(source?.payment), INVOICE_URL_KEYS);
  const available =
    Boolean(invoiceUrl) ||
    (amount != null && amount > 0) ||
    kind === 'consultation' ||
    (kind === 'diet' && settled && amount !== 0);

  let showInvoice = false;
  if (bucket === 'paid' || bucket === 'refunded' || bucket === 'partially_refunded') showInvoice = available;
  else if (bucket === 'partially_paid') showInvoice = available;
  else if (bucket === 'cancelled') showInvoice = available && hadPayment;
  else if (bucket === 'pending' || bucket === 'processing' || bucket === 'failed') showInvoice = false;
  else if (!bucket || bucket === 'unknown') showInvoice = settled && available;

  const receiptRows = records
    .map((row, index) => {
      const status = rowStatus(row);
      const url = urlOf(row, RECEIPT_URL_KEYS);
      return {
        id: firstText(row.id, row.payment_id, row.gateway_payment_id) || `payment-${index + 1}`,
        status,
        label: paymentStatusLabel(status, firstText(row.payment_status, row.status)),
        amount: amountOf(row.amount ?? row.paid_amount ?? row.total_amount),
        url,
      };
    })
    .filter((row) => SUCCESS_BUCKETS.has(row.status));

  const seen = new Set();
  const receipts = receiptRows.filter((row) => {
    const key = `${row.id}|${row.url}|${row.amount ?? ''}|${row.status}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const keepReceipts =
    bucket === 'paid' ||
    bucket === 'refunded' ||
    bucket === 'partially_refunded' ||
    bucket === 'partially_paid' ||
    (bucket === 'cancelled' && hadPayment) ||
    ((!bucket || bucket === 'unknown') && settled);

  const visibleReceipts = keepReceipts ? receipts : [];

  return {
    bucket,
    statusLabel: paymentStatusLabel(bucket, raw),
    showInvoice,
    invoiceUrl,
    receipts: visibleReceipts,
    receiptDownloads: visibleReceipts.filter((row) => row.url),
    refund: refundOf(source),
    /** True when successful payments exist and none of them include a receipt file. */
    receiptFileMissing: keepReceipts && visibleReceipts.length > 0 && visibleReceipts.every((row) => !row.url),
  };
};
