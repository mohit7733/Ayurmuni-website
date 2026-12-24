/** Appointment payment timeline from `payment.history` (consultation APIs). Port of app utils/paymentHistoryUtils.ts. */

const REFUND_ELIGIBLE_STATUSES = new Set(['cancelled', 'canceled', 'missed', 'expired', 'no_show', 'noshow']);

const pickPaymentHistory = (source) => {
  if (!source || typeof source !== 'object') return null;
  const list =
    source?.payment?.history ??
    source?.payment_history ??
    source?.appointment?.payment?.history ??
    source?.rawData?.payment?.history ??
    source?.rawData?.appointment?.payment?.history ??
    source?.raw?.payment?.history ??
    source?.raw?.appointment?.payment?.history;
  return Array.isArray(list) ? list : null;
};

/** `payment.refund.history` (or nested refund object) — same paths as the mobile app. */
const pickRefundHistory = (source) => {
  if (!source || typeof source !== 'object') return null;
  const candidates = [
    source?.payment?.refund?.history,
    source?.payment?.refund_history,
    source?.refund?.history,
    source?.appointment?.payment?.refund?.history,
    source?.appointment?.refund?.history,
    source?.rawData?.payment?.refund?.history,
    source?.rawData?.refund?.history,
    source?.raw?.payment?.refund?.history,
    source?.raw?.refund?.history,
  ];
  for (const list of candidates) {
    if (Array.isArray(list) && list.length) return list;
  }
  return null;
};

const historyLists = (source) => {
  if (!source || typeof source !== 'object') return [];
  return [
    source?.payment?.history,
    source?.payment_history,
    source?.refund?.history,
    source?.appointment?.payment?.history,
    source?.appointment?.refund?.history,
    source?.rawData?.payment?.history,
    source?.rawData?.refund?.history,
    source?.rawData?.appointment?.payment?.history,
    source?.rawData?.appointment?.refund?.history,
    source?.raw?.payment?.history,
    source?.raw?.refund?.history,
    source?.raw?.appointment?.payment?.history,
    source?.raw?.appointment?.refund?.history,
    source?.payment?.refund?.history,
    source?.payment?.refund_history,
  ].filter(Array.isArray);
};

const isRefundHistoryStatus = (status) => String(status || '').startsWith('refund');

const normalizeStatus = (status) => {
  const value = String(status || '').trim().toLowerCase();
  if (value === 'success' || value === 'captured') return 'paid';
  if (value === 'refunded' || value === 'refund_processed' || value === 'refund') return 'refund_paid';
  if (value === 'refund_requested' || value === 'refund_initiated') return 'refund_pending';
  if (
    value === 'refund_rejected' ||
    value === 'refund_declined' ||
    value === 'refund_denied' ||
    value === 'rejected'
  ) {
    return 'refund_rejected';
  }
  return value;
};

const REFUND_PROGRESS_STATUSES = new Set([
  'refund_paid',
  'refund_pending',
  'refund_failed',
  'refund_rejected',
]);

const REFUND_PROGRESS_TITLE = {
  refund_paid: 'Refunded',
  refund_pending: 'Refund initiated',
  refund_failed: 'Refund failed',
  refund_rejected: 'Refund rejected',
};

const mapHistoryEntry = (entry) => {
  const amountNum = Number(entry?.amount);
  return {
    status: normalizeStatus(entry?.status),
    label: entry?.label ? String(entry.label) : undefined,
    amount: entry?.amount != null && entry?.amount !== '' && Number.isFinite(amountNum) ? amountNum : null,
    currency: String(entry?.currency || 'INR'),
    reason: entry?.reason ? String(entry.reason) : undefined,
    at: entry?.at ? String(entry.at) : undefined,
    gateway_refund_id: entry?.gateway_refund_id ? String(entry.gateway_refund_id) : undefined,
  };
};

const timeOf = (at) => {
  if (!at) return Number.POSITIVE_INFINITY;
  const time = new Date(at).getTime();
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
};

/** Same `at` as refund rows: cancellation should appear before refund steps (cause → effect). */
const HISTORY_TIE_RANK = {
  paid: 10,
  pending: 20,
  failed: 25,
  confirmed: 30,
  completed: 35,
  cancelled: 40,
  canceled: 40,
  missed: 40,
  refund_pending: 50,
  refund_paid: 60,
  refund_failed: 70,
  refund_rejected: 80,
};

const historyTieRank = (status) => HISTORY_TIE_RANK[status] ?? 45;

const sortHistory = (list) =>
  [...list].sort((a, b) => {
    const byTime = timeOf(a.at) - timeOf(b.at);
    if (byTime !== 0) return byTime;
    return historyTieRank(a.status) - historyTieRank(b.status);
  });

const dedupeHistory = (list) => {
  const seen = new Set();
  return list.filter((entry) => {
    const key = `${entry.status}|${entry.at || ''}|${entry.amount ?? ''}|${entry.gateway_refund_id || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const mapHistoryEntries = (list) =>
  sortHistory(dedupeHistory(list.map(mapHistoryEntry).filter((entry) => entry.status)));

/** Payment steps only (`payment.history`), first matching source — matches the mobile app. */
export const getPaymentHistory = (...sources) => {
  for (const source of sources) {
    const list = pickPaymentHistory(source);
    if (!list?.length) continue;
    return withConfirmedStep(mapHistoryEntries(list), sources);
  }
  return withConfirmedStep([], sources);
};

/** Refund timeline from `payment.refund.history` (or fallback refund_* rows in `payment.history`). */
export const getRefundHistory = (...sources) => {
  for (const source of sources) {
    const list = pickRefundHistory(source);
    if (!list?.length) continue;
    return mapHistoryEntries(list);
  }
  return mapHistoryEntries(getPaymentHistory(...sources).filter((entry) => isRefundHistoryStatus(entry.status)));
};

/**
 * Single timeline for the website card: payment block then refund block (no cross-sort by time).
 * The app renders two sections in this order; merging by timestamp put refunds above cancellation.
 */
export const getAppointmentPaymentTimeline = (...sources) => {
  const payment = getPaymentHistory(...sources).filter((entry) => !isRefundHistoryStatus(entry.status));
  const refund = getRefundHistory(...sources);
  if (!refund.length) return payment;
  return [...payment, ...refund];
};

const appointmentStateOf = (source) =>
  String(
    source?.appointment_status ||
      source?.appointment?.appointment_status ||
      source?.appointment?.status ||
      '',
  )
    .trim()
    .toLowerCase();

/** After a successful payment, continue the track to the confirmed visit. */
const withConfirmedStep = (list, sources) => {
  const state = sources.map(appointmentStateOf).find((value) => value === 'confirmed' || value === 'completed');
  if (!state) return list;
  if (!list.some((entry) => entry.status === 'paid')) return list;
  if (list.some((entry) => ['confirmed', 'completed', 'cancelled', 'canceled', 'missed'].includes(entry.status))) {
    return list;
  }
  const paid = list.find((entry) => entry.status === 'paid');
  return sortHistory([
    ...list,
    {
      status: state,
      label: state === 'completed' ? 'Appointment completed' : 'Appointment confirmed',
      amount: null,
      currency: paid?.currency || 'INR',
      at: paid?.at,
    },
  ]);
};

const LEDGER_STATUS = {
  captured: 'paid',
  refund_requested: 'refund_pending',
  refund_initiated: 'refund_pending',
  refund_processed: 'refund_paid',
  refund_failed: 'refund_failed',
  refund_rejected: 'refund_rejected',
  refund_declined: 'refund_rejected',
  refund_denied: 'refund_rejected',
};

/** One row from GET payments/customer/history/ for this consultation. */
export const mapLedgerPayment = (entry) => {
  const event = String(entry?.event_type || '').trim().toLowerCase();
  const status =
    LEDGER_STATUS[event] ||
    (String(entry?.entry_type || '').toLowerCase() === 'credit' ? 'refund_paid' : 'paid');
  const amountNum = Number(entry?.amount);
  const note = entry?.note ? String(entry.note).trim() : '';
  const reason = /payment captured|payment complete/i.test(note) ? undefined : note || undefined;
  return {
    status,
    amount: Number.isFinite(amountNum) ? amountNum : null,
    currency: String(entry?.currency || 'INR'),
    reason,
    at: entry?.created_at ? String(entry.created_at) : undefined,
    gateway_refund_id: entry?.gateway_refund_id ? String(entry.gateway_refund_id) : undefined,
  };
};

const amountsMatch = (a, b) => {
  if (a == null || b == null) return true;
  return Math.abs(Number(a) - Number(b)) < 0.01;
};

const minutesApart = (a, b) => {
  if (!a || !b) return 0;
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a === b ? 0 : Infinity;
  return Math.abs(ta - tb) / 60000;
};

/** Visit history and the customer ledger both describe the same capture. */
const isSamePaymentEvent = (a, b) => {
  if (a.status !== b.status) return false;
  if (a.gateway_refund_id && b.gateway_refund_id && a.gateway_refund_id !== b.gateway_refund_id) return false;
  if (!amountsMatch(a.amount, b.amount)) return false;
  if (a.status === 'paid') return true;
  return minutesApart(a.at, b.at) <= 15;
};

const fillMissing = (base, extra) => ({
  ...base,
  amount: base.amount != null ? base.amount : extra.amount,
  reason: base.reason || extra.reason,
  at: base.at || extra.at,
  gateway_refund_id: base.gateway_refund_id || extra.gateway_refund_id,
  currency: base.currency || extra.currency,
});

export const mergePaymentHistory = (embedded = [], ledger = []) => {
  const kept = [];
  sortHistory([...embedded, ...ledger].filter((entry) => entry?.status)).forEach((entry) => {
    const match = kept.find((existing) => isSamePaymentEvent(existing, entry));
    if (!match) {
      kept.push({ ...entry });
      return;
    }
    const index = kept.indexOf(match);
    kept[index] = fillMissing(match, entry);
  });
  return sortHistory(kept);
};

/** Refund completed for a cancelled / missed appointment (list badge only). */
export const getCompletedRefund = (appointmentStatus, ...sources) => {
  const status = String(appointmentStatus || '').trim().toLowerCase();
  if (!REFUND_ELIGIBLE_STATUSES.has(status)) return null;
  const history = [...getRefundHistory(...sources), ...getPaymentHistory(...sources)];
  const refund = [...history].reverse().find((entry) => entry.status === 'refund_paid');
  if (!refund) return null;
  return { amount: refund.amount, at: refund.at, refundId: refund.gateway_refund_id };
};

/** Latest refund step from consultation history (newest event wins — not “initiated” over a later reject). */
export const getRefundProgress = (appointmentStatus, ...sources) => {
  const status = String(appointmentStatus || '').trim().toLowerCase();
  if (!REFUND_ELIGIBLE_STATUSES.has(status)) return null;
  const history = [...getRefundHistory(...sources), ...getPaymentHistory(...sources)];
  const latest = [...history].reverse().find((entry) => REFUND_PROGRESS_STATUSES.has(entry.status));
  if (!latest) return null;
  const title =
    REFUND_PROGRESS_TITLE[latest.status] ||
    String(latest.status || '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  return { ...latest, title };
};

export const PAYMENT_STATUS_LABELS = {
  paid: 'Payment complete',
  confirmed: 'Appointment confirmed',
  completed: 'Appointment completed',
  pending: 'Payment pending',
  failed: 'Payment failed',
  refunded: 'Refunded',
  cancelled: 'Appointment cancelled',
  canceled: 'Appointment cancelled',
  missed: 'Appointment missed',
  refund_pending: 'Refund initiated',
  refund_paid: 'Refund completed',
  refund_failed: 'Refund failed',
  refund_rejected: 'Refund rejected',
};

const toMoney = (value) => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const pickPaymentRoot = (...sources) => {
  for (const source of sources) {
    if (!source) continue;
    if (source?.payment && typeof source.payment === 'object') return source.payment;
    if (source?.summary && typeof source.summary === 'object' && source?.amount != null) {
      return source;
    }
  }
  return null;
};

/** Same fee / GST / platform / total rows the app prescription screen shows. */
export const getPaymentBreakdown = (...sources) => {
  const payment = pickPaymentRoot(...sources);
  if (!payment) return null;

  const summary =
    payment?.summary && typeof payment.summary === 'object' ? payment.summary : payment;

  const consultationFee = toMoney(
    summary?.consultation_fee ?? summary?.taxable_consultation_fee ?? payment?.consultation_fee,
  );
  const platformFee = toMoney(summary?.platform_fee ?? payment?.platform_fee);
  const platformFeePercent = toMoney(
    payment?.platform_fee_percent ?? summary?.platform_fee_percent,
  );
  const gst = toMoney(summary?.gst ?? payment?.gst);
  const gstPercent = toMoney(payment?.gst_percent ?? summary?.gst_percent ?? summary?.gst_rate);
  const couponDiscount = toMoney(summary?.coupon_discount ?? payment?.coupon_discount);
  const couponCode =
    payment?.coupon_code || summary?.coupon_code
      ? String(payment?.coupon_code || summary?.coupon_code)
      : null;
  const total = toMoney(
    summary?.total_payable_amount ?? payment?.amount ?? payment?.total_amount ?? payment?.paid_amount,
  );
  const status = payment?.status ? String(payment.status).trim().toLowerCase() : null;

  const structuredLines = [
    consultationFee != null
      ? { key: 'consultation_fee', label: 'Consultation fee', amount: consultationFee }
      : null,
    couponDiscount != null && couponDiscount > 0
      ? {
          key: 'coupon_discount',
          label: couponCode ? `Coupon (${couponCode})` : 'Coupon discount',
          amount: -Math.abs(couponDiscount),
          muted: true,
        }
      : null,
    platformFee != null && platformFee !== 0
      ? {
          key: 'platform_fee',
          label:
            platformFeePercent != null && platformFeePercent > 0
              ? `Platform fee (${platformFeePercent}%)`
              : 'Platform fee',
          amount: platformFee,
        }
      : null,
    gst != null && gst !== 0
      ? {
          key: 'gst',
          label: gstPercent != null && gstPercent > 0 ? `GST (${gstPercent}%)` : 'GST',
          amount: gst,
        }
      : null,
    total != null ? { key: 'total', label: 'Total paid', amount: total, emphasize: true } : null,
  ].filter(Boolean);

  let lines = structuredLines;
  if (lines.length === 0) {
    const apiLines = Array.isArray(summary?.lines) ? summary.lines : [];
    lines = apiLines
      .map((line, index) => {
        const amount = toMoney(line?.amount ?? line?.value ?? line?.total ?? line?.fee);
        const label = String(line?.label || line?.name || line?.title || line?.description || '').trim();
        if (!label || amount == null) return null;
        return {
          key: `api-${index}-${label}`,
          label,
          amount,
          emphasize: Boolean(line?.emphasize || line?.is_total),
          muted: Boolean(line?.muted || line?.is_discount),
        };
      })
      .filter(Boolean);
  }

  if (!lines.length && total == null && consultationFee == null) return null;

  if (total != null && !lines.some((line) => line.emphasize || /total/i.test(line.label))) {
    lines.push({ key: 'total', label: 'Total paid', amount: total, emphasize: true });
  }

  return { consultationFee, platformFee, gst, total, status, lines };
};

export const formatPaymentStatusLabel = (status) =>
  PAYMENT_STATUS_LABELS[status ?? ''] ||
  String(status ?? '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

/** Tone for the timeline dot / text. */
export const getPaymentStatusTone = (status) => {
  if (status === 'paid' || status === 'refund_paid' || status === 'confirmed' || status === 'completed') return 'success';
  if (status === 'refund_pending' || status === 'pending') return 'warning';
  if (
    ['failed', 'refund_failed', 'refund_rejected', 'cancelled', 'canceled', 'missed'].includes(status)
  ) {
    return 'danger';
  }
  return 'neutral';
};

/** Backend reason codes like `personal_or_unforeseen_circumstance` become readable text. */
export const formatPaymentReason = (reason) => {
  if (!reason) return '';
  if (/\s/.test(reason)) return reason;
  const text = reason.replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const formatPaymentTimestamp = (at) => {
  if (!at) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const meridiem = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${hours}:${minutes} ${meridiem}`;
};