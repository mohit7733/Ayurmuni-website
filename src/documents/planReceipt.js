// Care-plan receipt. Amounts come from the purchase the server stored.
// GST is printed only when that purchase includes a GST amount.
import { readInvoiceCode } from './invoiceCode';
import {
  buildBillToBlock,
  formatInvoiceDate,
  INVOICE_FOOTER,
  invoiceSellerBlock,
  RECEIPT_BRAND,
  taxRateLabel,
} from './documentData';

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const moneyText = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
};

const explicit = (value) => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const feeBlock = (plan) => {
  const candidates = [plan?.fees, plan?.fee, plan?.purchase?.fees, plan?.checkout?.fees, plan?.package?.fees];
  return candidates.find((block) => block && typeof block === 'object' && !Array.isArray(block)) || {};
};

/** Payment status only when the purchase API sent one. Plan status is not a payment. */
const paymentStatusLabel = (plan) => {
  const raw = String(plan.payment_status || plan.payment?.status || '').trim();
  if (!raw) return '';
  const source = raw.toLowerCase();
  if (['success', 'captured', 'paid', 'completed'].includes(source)) return 'Paid';
  if (source === 'pending') return 'Pending';
  if (source === 'refunded') return 'Refunded';
  if (source === 'failed') return 'Failed';
  if (source === 'cancelled' || source === 'canceled') return 'Cancelled';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const buyer = (profile) => {
  const data = profile?.data && typeof profile.data === 'object' ? profile.data : profile || {};
  const name = [data.first_name, data.last_name].filter(Boolean).join(' ').trim() || data.name || data.full_name || '';
  return buildBillToBlock({
    patient_name: name,
    patient_phone: data.phone_number || data.phone || '',
    patient_email: data.email || '',
  });
};

/** Same sheet as the consultation receipt: sender, bill to, charges, no delivery block. */
export const buildPlanReceiptDocument = ({ plan = {}, profile, catalog } = {}) => {
  const fees = { ...feeBlock(catalog), ...feeBlock(plan) };
  const selling = explicit(fees.selling_price ?? fees.selling);
  const gst = explicit(fees.gst_amount ?? fees.gstAmount ?? fees.gst);
  const gstPercent = explicit(fees.gst_percent ?? fees.gstPercent) || 0;
  const platform = explicit(fees.platform_fee ?? fees.platformFee);
  const paid = explicit(plan.paid_price ?? fees.total_payable_amount ?? fees.totalPayable) ?? 0;
  const name = String(plan.name || catalog?.name || plan.package_name || plan.plan_name || 'Care plan').trim() || 'Care plan';
  const gstInsidePrice = gst != null && gst > 0 && selling != null && selling > gst && Math.abs(selling - paid) < 0.05;
  const taxable = gstInsidePrice
    ? round2(selling - gst)
    : selling != null
      ? round2(selling)
      : round2(paid - (gst || 0) - (platform || 0));
  const tax = gst != null ? round2(gst) : 0;
  const grand = paid > 0 ? round2(paid) : round2(taxable + tax + (platform || 0));

  const lineItems = [
    {
      sno: 1,
      description: name,
      qty: '1',
      rate: moneyText(taxable),
      taxableValue: moneyText(taxable),
      total: moneyText(taxable),
    },
  ];
  if (platform != null && Math.abs(platform) >= 0.005) {
    lineItems.push({
      sno: 2,
      description: 'Platform fee',
      qty: '1',
      rate: moneyText(platform),
      taxableValue: moneyText(platform),
      total: moneyText(platform),
    });
  }

  const statusLabel = paymentStatusLabel(plan);

  return {
    variant: 'invoice',
    brand: RECEIPT_BRAND,
    documentHeading: 'INVOICE',
    from: invoiceSellerBlock({}),
    billTo: buyer(profile),
    shipTo: null,
    leftMetaTitle: 'Invoice Details-',
    leftMeta: [
      { label: 'Invoice Date', value: formatInvoiceDate(plan.paid_at || plan.starts_at || plan.created_at) || '-' },
      ...(readInvoiceCode(plan, catalog)
        ? [{ label: 'Invoice Code', value: readInvoiceCode(plan, catalog) }]
        : []),
      { label: 'Plan', value: name },
    ],
    rightMeta: [
      ...(statusLabel ? [{ label: 'Payment Status', value: statusLabel }] : []),
      ...(plan.payment_gateway ? [{ label: 'Payment Method', value: String(plan.payment_gateway) }] : []),
      ...(plan.gateway_payment_id || plan.payment_id
        ? [{ label: 'Payment ID', value: String(plan.gateway_payment_id || plan.payment_id) }]
        : []),
      ...(plan.gateway_order_id ? [{ label: 'Order ID', value: String(plan.gateway_order_id) }] : []),
      ...(plan.currency ? [{ label: 'Currency', value: String(plan.currency) }] : []),
    ],
    lineItems,
    totals: [
      { label: 'Qty', value: '1' },
      { label: 'Rate', value: '-' },
      {
        label: 'Taxable',
        value: moneyText(round2(taxable + (platform != null && Math.abs(platform) >= 0.005 ? platform : 0))),
      },
      {
        label: 'Amount',
        value: moneyText(round2(taxable + (platform != null && Math.abs(platform) >= 0.005 ? platform : 0))),
      },
    ],
    taxBreakdown: [{ type: 'IGST', rate: taxRateLabel(gstPercent), amount: moneyText(tax) }],
    grandTotal: moneyText(grand),
    showSignature: false,
    hideDeclaration: true,
    footerNote: INVOICE_FOOTER,
  };
};
