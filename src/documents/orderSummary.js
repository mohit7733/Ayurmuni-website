// Product-order bill and invoice amounts, matching the app (feature/meta-app, 2af5784).
const SUBTRACT_EFFECTS = ["subtract", "deduct", "minus", "discount", "credit", "less"];
const summaryAmount = (value) => {
  if (value == null || value === "" || typeof value === "boolean") return null;
  const raw = typeof value === "object" ? value.amount ?? value.flat ?? value.value ?? value.charge ?? value.charges ?? value.fee : value;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};
const isSummaryBlock = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const summaryLabel = (key) => {
  const text = String(key || "").replace(/[_-]+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Charge";
};
const isSummaryTax = (key, label = "") => /(^|_)(gst|igst|cgst|sgst|ugst|tax)(_|$)/i.test(key) || /\b(i?gst|cgst|sgst|tax)\b/i.test(label);
const isSummaryTotal = (key) => /^(total|total_amount|total_payable|total_payable_amount|payable_amount|grand_total|amount_paid|paid_amount|net_payable)$/i.test(
  key
);
const isSummaryDeduction = (key) => /discount|coupon|credit|cashback|wallet|redeem/i.test(key);
const readSummaryLines = (block) => {
  const lines = Array.isArray(block?.lines) ? block.lines : [];
  const out = [];
  lines.forEach((line) => {
    if (!isSummaryBlock(line)) return;
    const amount = summaryAmount(line.amount ?? line.value ?? line.total ?? line.fee);
    if (amount == null) return;
    const key = String(line.key ?? line.code ?? "").trim().toLowerCase();
    const label = String(line.label ?? line.name ?? line.title ?? "").trim() || summaryLabel(key);
    const effect = String(line.effect ?? "").trim().toLowerCase();
    const deduct = SUBTRACT_EFFECTS.includes(effect) || !effect && isSummaryDeduction(key || label);
    out.push({
      key,
      label,
      amount: deduct ? -Math.abs(amount) : amount,
      couponCode: String(line.coupon_code ?? "").trim()
    });
  });
  return out;
};
const summaryLineLabel = (line, fallbackCode = "") => {
  const code = line.couponCode || (line.amount < 0 ? fallbackCode : "");
  if (!code || line.label.includes(code)) return line.label;
  return `${line.label} (${code})`;
};
const ORDER_BASE_KEYS = /^(items?_subtotal|items?_total|subtotal|sub_total|products?_total|cart_subtotal|cart_total|items_after_discount)$/;
const ORDER_CHARGE_GROUPS = [
  {
    keys: ["discount", "total_discount", "coupon_discount", "promo_discount", "discount_amount"],
    label: "Discount",
    deduct: true
  },
  {
    keys: ["delivery_amount", "delivery_charge", "delivery_charges", "shipping_charges", "shipping", "shipping_charge"],
    label: "Delivery charges"
  },
  { keys: ["cod_charges", "cod_charge", "cod_fee", "cod_amount"], label: "COD charges" },
  { keys: ["platform_fee", "platform_charges", "platform_charge"], label: "Platform fee" },
  { keys: ["convenience_fee", "convenience", "convenience_charge", "convenience_charges"], label: "Convenience fee" },
  { keys: ["service_fee", "service_charge", "service_charges"], label: "Service fee" },
  { keys: ["gift_wrap_charges", "gift_wrap_amount", "gift_wrap_fee", "gift_wrap"], label: "Gift wrap" },
  { keys: ["other_charges", "other_charge"], label: "Other charges" },
  { keys: ["additional_charges", "additional_charge"], label: "Additional charges" },
  { keys: ["package_credit"], label: "Package credit", deduct: true },
  { keys: ["wallet_amount", "wallet_credit", "wallet_used"], label: "Wallet", deduct: true }
];
const ORDER_GST_KEYS = ["product_gst", "gst_amount", "gst", "tax_amount", "tax", "igst", "igst_amount"];
const orderSummaryBlock = (order) => {
  const candidates = [
    order?.amount_breakup,
    order?.amount_breakdown,
    order?.summary,
    order?.fee_breakup,
    order?.fee_breakdown,
    order?.payment?.amount_breakup,
    order?.payment?.summary
  ].filter(isSummaryBlock);
  return candidates.find((block) => readSummaryLines(block).length > 0) || candidates.find(
    (block) => summaryAmount(block.items_total ?? block.subtotal ?? block.total_amount ?? block.total_payable_amount) != null
  ) || null;
};
const firstIn = (block, keys) => {
  for (const key of keys) {
    const value = summaryAmount(block?.[key]);
    if (value != null) return value;
  }
  return null;
};
const readOrderSummary = (order) => {
  const block = orderSummaryBlock(order);
  if (!block) return null;
  const lines = readSummaryLines(block);
  const code = String(
    block.coupon_code || order?.coupon_code || order?.coupon?.code || order?.promo_code || ""
  ).trim();
  const baseLine = lines.find((line) => ORDER_BASE_KEYS.test(line.key));
  const itemsTotal = baseLine?.amount ?? firstIn(block, ["items_subtotal", "items_total", "item_total", "subtotal", "products_total"]);
  const taxLines = lines.filter((line) => isSummaryTax(line.key, line.label));
  const splitGst = ["cgst", "sgst", "ugst", "cgst_amount", "sgst_amount"].reduce(
    (sum, key) => sum + (summaryAmount(block[key]) || 0),
    0
  );
  const gstDirect = firstIn(block, ORDER_GST_KEYS);
  const gst = taxLines.length ? taxLines.reduce((sum, line) => sum + line.amount, 0) : gstDirect ?? (splitGst > 0 ? splitGst : null);
  const charges = [];
  lines.forEach((line) => {
    if (ORDER_BASE_KEYS.test(line.key) || isSummaryTotal(line.key)) return;
    if (isSummaryTax(line.key, line.label)) return;
    if (Math.abs(line.amount) < 0.005) return;
    charges.push({ key: line.key, label: summaryLineLabel(line, code), amount: line.amount });
  });
  const totalLine = lines.find((line) => isSummaryTotal(line.key));
  const total = firstIn(block, ["total_amount", "total_payable_amount", "payable_amount", "grand_total"]) ?? totalLine?.amount ?? null;
  const gap = () => itemsTotal != null && total != null ? total - (itemsTotal + (gst || 0) + charges.reduce((sum, charge) => sum + charge.amount, 0)) : null;
  // With no API lines, every explicit charge on the summary is shown. The app's
// gap check can drop them when a discount and several charges offset each other.
const fillsGap = (amount) => {
  if (!lines.length) return true;
    const missing = gap();
    if (missing == null) return true;
    return Math.abs(missing - amount) < Math.abs(missing) - 0.005;
  };
  const seen = new Set(lines.map((line) => line.key));
  const charged = new Set(charges.map((charge) => charge.key));
  ORDER_CHARGE_GROUPS.forEach((group) => {
    if (group.keys.some((key) => charged.has(key))) return;
    const value = firstIn(block, group.keys);
    if (value == null || Math.abs(value) < 0.005) return;
    const amount = group.deduct ? -Math.abs(value) : value;
    // The backend returns the same amount as both other_charges and additional_charges.
    if (
      !lines.length &&
      group.keys[0] === "additional_charges" &&
      charges.some((charge) => charge.key === "other_charges" && charge.amount === amount)
    ) return;
    if (!fillsGap(amount)) return;
    const key = group.keys[0];
    charges.push({
      key,
      label: summaryLineLabel({ key, label: group.label, amount, couponCode: "" }, code),
      amount
    });
  });
  if (gap() != null) {
    const known = new Set([
      ...ORDER_CHARGE_GROUPS.flatMap((group) => group.keys),
      ...ORDER_GST_KEYS,
      ...seen
    ]);
    Object.keys(block).forEach((key) => {
      if (known.has(key) || !/(fee|charge|charges)$/.test(key)) return;
      const value = summaryAmount(block[key]);
      if (value == null || value <= 0 || !fillsGap(value)) return;
      charges.push({ key, label: summaryLabel(key), amount: value });
    });
  }
  if (!lines.length && itemsTotal == null && !charges.length) return null;
  const gstPercent = firstIn(block, ["gst_percent", "gst_percentage", "tax_percent", "gst_rate"]);
  return {
    itemsTotal,
    gst: gst != null ? Math.max(0, gst) : null,
    gstPercent: gstPercent != null && gstPercent > 0 ? gstPercent : 0,
    charges,
    total,
    itemsLabel: baseLine?.label || "Items total",
    gstLabel: taxLines.length === 1 ? taxLines[0].label : "GST / Tax",
    deliveryLabel: lines.find((line) => ORDER_CHARGE_GROUPS[1].keys.includes(line.key))?.label || "Delivery"
  };
};
const isDeliveryKey = (key) => ORDER_CHARGE_GROUPS[1].keys.includes(key);
const buildOrderSummaryRows = (order, format, fallbackItemsTotal = 0) => {
  const summary = readOrderSummary(order);
  if (!summary) return null;
  const rows = [
    { label: summary.itemsLabel, value: format(summary.itemsTotal ?? fallbackItemsTotal) }
  ];
  summary.charges.forEach((charge) => {
    rows.push({
      label: charge.label,
      value: charge.amount < 0 ? `- ${format(Math.abs(charge.amount))}` : format(charge.amount)
    });
  });
  if (summary.gst != null && summary.gst > 0) {
    rows.push({ label: summary.gstLabel, value: format(summary.gst) });
  }
  if (!summary.charges.some((charge) => isDeliveryKey(charge.key))) {
    rows.push({ label: summary.deliveryLabel, value: "Free" });
  }
  return rows;
};
export {
  buildOrderSummaryRows,
  isDeliveryKey,
  readOrderSummary
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

/** Neutral label: only an explicit API value is ever called a platform fee. */
export const UNEXPLAINED_LABEL = 'Adjustment';

export const orderSummaryDifference = (order, payment, inferredTax = 0) => {
  const summary = readOrderSummary(order);
  const total =
    summary?.total ?? summaryAmount(order?.total_amount ?? order?.payable_amount ?? order?.grand_total);
  if (total == null) return 0;
  const sum = summary
    ? (summary.itemsTotal ?? payment.itemsTotal ?? 0) +
      (summary.gst || 0) +
      summary.charges.reduce((acc, charge) => acc + charge.amount, 0)
    : payment.itemsTotal -
      payment.discount +
      payment.giftWrap +
      payment.platformFee +
      (payment.gst || inferredTax || 0) +
      payment.shipping +
      payment.cod +
      legacyOtherCharges(order).reduce((acc, charge) => acc + charge.amount, 0);
  const diff = round2(total - sum);
  return Math.abs(diff) >= 0.01 ? diff : 0;
};

/** Legacy orders without a summary: other explicit charges the API returned. */
export const legacyOtherCharges = (order) => {
  const other = summaryAmount(order?.other_charges);
  const additional = summaryAmount(order?.additional_charges);
  const out = [];
  if (other && other > 0) out.push({ key: 'other_charges', label: 'Other charges', amount: other });
  if (additional && additional > 0 && !(other && other === additional)) {
    out.push({ key: 'additional_charges', label: 'Additional charges', amount: additional });
  }
  return out;
};

/** Bill summary rows, in the same order and with the same labels as the app. */
export const buildOrderBillRows = (order, payment, format) => {
  let rows = buildOrderSummaryRows(order, format, payment.itemsTotal);
  if (!rows) {
    rows = [{ label: 'Items total', value: format(payment.itemsTotal) }];
    const add = (label, value) => {
      if (value > 0) rows.push({ label, value: format(value) });
    };
    if (payment.discount > 0) {
      rows.push({ label: 'Discount', value: '- ' + format(payment.discount) });
    }
    add('Gift wrap', payment.giftWrap);
    add('Platform fee', payment.platformFee);
    add('GST / Tax', payment.gst);
    rows.push({ label: 'Delivery', value: payment.shipping > 0 ? format(payment.shipping) : 'Free' });
    add('COD charges', payment.cod);
    legacyOtherCharges(order).forEach((charge) => add(charge.label, charge.amount));
  }
  const diff = orderSummaryDifference(order, payment);
  if (diff) {
    rows.push({
      label: UNEXPLAINED_LABEL,
      value: diff < 0 ? '- ' + format(Math.abs(diff)) : format(diff),
    });
  }
  return rows.map((row) => (row.value.startsWith('- ') ? { ...row, tone: 'success' } : row));
};
