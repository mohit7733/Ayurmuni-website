const toNumber = (value) => {
  if (value == null || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Integer paise for sum / visibility checks. Not used for currency display. */
export const rupeesToPaise = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Number((n * 100).toFixed(0));
};

const asObject = (value) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : null;

const amountFromPaymentEntity = (entity, fallbackRupees) => {
  const raw = toNumber(entity?.amount);
  if (!raw) return fallbackRupees;
  if (raw >= 1000 && Number.isInteger(raw)) return raw / 100;
  return raw;
};

const firstPresentNumber = (sources, keys) => {
  for (const source of sources) {
    const object = asObject(source);
    if (!object) continue;
    for (const key of keys) {
      const raw = object[key];
      if (raw == null || raw === '' || typeof raw === 'object') continue;
      const n = Number(raw);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
};

const firstFinite = (sources, keys) => {
  for (const source of sources) {
    const object = asObject(source);
    if (!object) continue;
    for (const key of keys) {
      const raw = object[key];
      if (raw == null || raw === '') continue;
      if (typeof raw === 'object') {
        const nested = raw.amount ?? raw.flat ?? raw.value ?? raw.gst_amount ?? raw.fee;
        if (nested == null || nested === '' || typeof nested === 'object') continue;
        const nestedNumber = Number(nested);
        if (Number.isFinite(nestedNumber)) return nestedNumber;
        continue;
      }
      const n = Number(raw);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
};

const firstText = (sources, keys) => {
  for (const source of sources) {
    const object = asObject(source);
    if (!object) continue;
    for (const key of keys) {
      const raw = object[key];
      if (raw == null || raw === '') continue;
      if (typeof raw === 'object') {
        const nested = raw.code || raw.coupon_code || raw.name;
        if (nested) return String(nested).trim();
        continue;
      }
      const text = String(raw).trim();
      if (text) return text;
    }
  }
  return '';
};

const collectFeeSources = (receipt, notes, entity, info) => {
  const payment = asObject(receipt?.payment) || asObject(receipt?.payment_details);
  const summary = asObject(receipt?.summary) || asObject(payment?.summary);
  const infoNotes = asObject(info?.notes) || asObject(info?.data?.notes) || asObject(info?.order?.notes);
  const snapshot =
    asObject(receipt?.fee_snapshot) ||
    asObject(payment?.fee_snapshot) ||
    asObject(info?.fee_snapshot) ||
    asObject(info?.breakdown) ||
    asObject(info?.fee_breakdown);
  const fees =
    asObject(receipt?.fees) ||
    asObject(payment?.fees) ||
    asObject(summary?.fees) ||
    asObject(info?.fees);
  return [summary, fees, payment, receipt, notes, infoNotes, snapshot, entity, asObject(info)];
};

export const getConsultationPaymentEntity = (receipt) => {
  const info = receipt?.payment_information;
  return (
    info?.payload?.payment?.entity ||
    info?.payment?.entity ||
    info?.payload?.entity ||
    null
  );
};

export const getConsultationPaymentNotes = (receipt) => {
  const entity = getConsultationPaymentEntity(receipt);
  const notes = entity?.notes;
  return notes && typeof notes === 'object' ? notes : {};
};

/** Consultation-detail payload shaped like the receipt the app merges in. */
export const receiptFromConsultationDetail = (payload) => {
  const root =
    payload?.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? payload.data
      : payload;
  if (!root || typeof root !== 'object') return null;
  const appointment = asObject(root.appointment) || root;
  const payment = asObject(appointment.payment) || asObject(root.payment);
  if (!payment) return null;
  const doctor = asObject(root.doctor) || asObject(appointment.doctor) || {};
  const patient = asObject(appointment.patient) || asObject(root.patient) || {};
  return {
    ...appointment,
    consultation_id: appointment.consultation_id || root.consultation_id,
    doctor_name: doctor.doctor_name || appointment.doctor_name,
    info: {
      doctor_name: doctor.doctor_name || appointment.doctor_name,
      doctor_id: doctor.doctor_id || doctor.id,
      doctor_image: doctor.doctor_image || doctor.image || null,
      doctor_specialization: doctor.doctor_specialization || doctor.specialization || null,
    },
    patient,
    patient_name: patient.patient_name || patient.name || appointment.patient_name,
    payment,
    summary: asObject(payment.summary) || asObject(appointment.summary),
    payment_status: payment.status || payment.payment_status,
    paid_at: payment.paid_at,
    consultation_fees: payment.consultation_fee ?? payment.consultation_fees,
    amount: payment.total_payable_amount ?? payment.amount,
    appointment,
  };
};

/** Pull a payment/summary block off a consultation-detail payload. */
export const extractConsultationPayment = (payload) => {
  const root = payload?.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
    ? payload.data
    : payload;
  if (!root || typeof root !== 'object') return null;
  return (
    asObject(root.payment) ||
    asObject(root.appointment?.payment) ||
    asObject(root.consultation?.payment) ||
    null
  );
};

export const mergeReceiptPayment = (receipt, payment) => {
  if (!receipt || !payment) return receipt;
  return {
    ...receipt,
    package: asObject(receipt.package) || asObject(payment.package),
    payment: asObject(receipt.payment) || payment,
    summary: asObject(receipt.summary) || asObject(payment.summary),
  };
};

const percentLabel = (label, percent) =>
  percent > 0 && !/\(\s*\d/.test(label) ? `${label} (${String(percent).replace(/\.0+$/, '')}%)` : label;

const METHOD_LABELS = {
  upi: 'UPI',
  nb: 'Net banking',
  netbanking: 'Net banking',
  net_banking: 'Net banking',
  card: 'Card',
  credit_card: 'Card',
  debit_card: 'Card',
  wallet: 'Wallet',
  emi: 'EMI',
  cod: 'Cash on delivery',
  cash: 'Cash',
  cashfree: 'Cashfree',
  razorpay: 'Razorpay',
  icici: 'ICICI',
  payphi: 'PayPhi',
  package: 'Package',
  package_entitlement: 'Package',
};

const labelPaymentMethod = (value) => {
  const raw = String(value || '').trim();
  if (!raw || raw === '—' || raw === '-') return '';
  const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
  return METHOD_LABELS[key] || raw.charAt(0).toUpperCase() + raw.slice(1);
};

const methodFromNode = (node) => {
  const object = asObject(node);
  if (!object) return '';
  for (const key of ['method', 'payment_group', 'payment_type', 'payment_method']) {
    const value = object[key];
    if (typeof value === 'string' && value.trim()) return labelPaymentMethod(value);
  }
  const nested = asObject(object.payment_method);
  if (nested) {
    const key = Object.keys(nested).find((name) => nested[name]);
    const labeled = labelPaymentMethod(key);
    if (labeled) return labeled;
  }
  return '';
};

/** The visit was booked against a plan. That alone is not a rupee payment. */
const isPackageVisit = (receipt, info, payment) => {
  if (receipt?.funded_by_package === true || payment?.funded_by_package === true) return true;
  const source = String(info?.source || payment?.source || receipt?.source || '').toLowerCase();
  if (source === 'package_entitlement') return true;
  const method = String(
    receipt?.payment_method || payment?.payment_method || payment?.payment_type || '',
  )
    .trim()
    .toLowerCase();
  return method === 'package' || method === 'package_entitlement';
};

/** Purchase id and plan name when the receipt includes a package. */
const readReceiptPackage = (receipt, info, payment) => {
  const pkg = asObject(receipt?.package) || asObject(info?.package) || asObject(payment?.package) || {};
  const sources = [pkg, info, payment];
  const purchaseId = firstText(sources, ['package_purchase_id', 'purchase_id']);
  const catalogId = firstText([pkg, info, payment], ['package_id']);
  const name =
    firstText([pkg], ['name', 'package_name', 'package_name_snapshot', 'plan_name']) ||
    firstText([info, payment, receipt], ['package_name', 'package_name_snapshot', 'plan_name']);
  return {
    name,
    id: purchaseId || catalogId,
  };
};

/** Instrument (UPI, card) when the gateway stored one, otherwise the gateway or package. */
const readPaymentMethodLabel = (receipt, entity, info, payment) => {
  const instrument =
    methodFromNode(entity) ||
    methodFromNode(info?.payment) ||
    methodFromNode(payment) ||
    methodFromNode(receipt);
  if (instrument) return instrument;

  const source = String(info?.source || payment?.source || receipt?.source || '').toLowerCase();
  if (source === 'package_entitlement' || receipt?.funded_by_package === true) return 'Package';

  return (
    labelPaymentMethod(
      receipt?.payment_gateway ||
        payment?.payment_gateway ||
        info?.gateway ||
        info?.payment_gateway ||
        payment?.gateway,
    ) || '—'
  );
};

export const parseConsultationReceiptBreakdown = (receipt) => {
  const notes = getConsultationPaymentNotes(receipt);
  const entity = getConsultationPaymentEntity(receipt);
  const info = asObject(receipt?.payment_information) || {};
  const payment = asObject(receipt?.payment) || asObject(receipt?.payment_details);
  const summary = asObject(receipt?.summary) || asObject(payment?.summary);
  const sources = collectFeeSources(receipt, notes, entity, info);

  const consultationFee = firstFinite(sources, [
    'consultation_fee',
    'consultation_fees',
    'listed_amount',
    'listed',
  ]);
  const platformFee = firstFinite(sources, ['platform_fee', 'platformFee', 'platform_charges']);
  const platformFeePercent = firstFinite(sources, [
    'platform_fee_percent',
    'platformFeePercent',
    'platform_fee_percentage',
  ]);
  const convenienceFeeRaw = firstFinite(sources, [
    'convenience',
    'convenience_fee',
    'convenienceFee',
  ]);
  const serviceFee = firstFinite(sources, ['service_fee', 'serviceFee']);
  const convenienceFee =
    convenienceFeeRaw ||
    (platformFee > 0 && serviceFee === platformFee ? 0 : serviceFee);
  const packageVisit = isPackageVisit(receipt, info, payment);
  let gstAmount = firstFinite(sources, ['gst_amount', 'gstAmount', 'gst', 'tax_amount']);
  let gstPercent = firstFinite(sources, [
    'gst_percent',
    'gst_percentage',
    'gstPercent',
    'tax_percent',
  ]);
  // A plan visit often stores GST as 0 because the patient pays nothing now.
  // The rate on the same payment still applies to the consultation fee.
  if (packageVisit && gstAmount <= 0 && gstPercent > 0 && consultationFee > 0) {
    gstAmount = Math.round(consultationFee * gstPercent) / 100;
  }
  const discount = firstFinite(sources, [
    'coupon_discount',
    'discount',
    'discount_amount',
    'promo_discount',
  ]);
  const couponCode = firstText(sources, ['coupon_code', 'couponCode', 'coupon']);
  const walletAmount = firstFinite(sources, [
    'wallet_amount',
    'wallet_used',
    'amount_from_wallet',
    'wallet_debit',
    'paid_from_wallet',
  ]);
  const administrativeCharges = firstFinite(sources, [
    'administrative_charges',
    'administrativeCharges',
  ]);
  const digitalReportAccess = firstFinite(sources, [
    'digital_report_access',
    'digitalReportAccess',
  ]);

  const apiAmount = firstPresentNumber(
    [summary, payment, receipt],
    ['total_payable_amount', 'total_amount', 'amount', 'totalPaid', 'grand_total'],
  );
  const totalFromParts =
    consultationFee - discount + platformFee + convenienceFee + gstAmount + administrativeCharges + digitalReportAccess;
  const payable = totalFromParts > 0 ? totalFromParts : consultationFee;
  const totalPaid =
    apiAmount != null ? apiAmount : amountFromPaymentEntity(entity, payable);

  const methodLabel = readPaymentMethodLabel(receipt, entity, info, payment);
  const packageInfo = readReceiptPackage(receipt, info, payment);

  const apiLines = Array.isArray(summary?.lines)
    ? summary.lines
        .map((line) => {
          if (!line || typeof line !== 'object') return null;
          const amount = toNumber(line.amount);
          const effect = line.effect === 'subtract' || line.effect === 'minus' ? 'subtract' : 'add';
          const label = String(line.label || '').trim();
          if (!label) return null;
          return { key: String(line.key || ''), label, amount, effect };
        })
        .filter(Boolean)
    : [];

  const partsSum = consultationFee - discount + platformFee + convenienceFee + gstAmount + administrativeCharges + digitalReportAccess;

  return {
    consultationFee,
    platformFee,
    platformFeePercent,
    convenienceFee,
    gstAmount,
    gstPercent,
    discount,
    couponCode,
    walletAmount,
    administrativeCharges,
    digitalReportAccess,
    listedAmount: firstFinite(sources, ['listed_amount']) || consultationFee,
    totalPaid,
    apiAmount,
    packageVisit,
    partsSum,
    totalsMatch: rupeesToPaise(partsSum) === rupeesToPaise(totalPaid),
    apiLines,
    paymentMethod: methodLabel,
    packageName: packageInfo.name,
    packageId: packageInfo.id,
    paymentStatus: String(receipt?.payment_status || payment?.status || entity?.status || '').trim(),
    paymentId: String(
      entity?.id ||
        info?.cf_payment_id ||
        info?.gateway_payment_id ||
        info?.razorpay_payment_id ||
        receipt?.payment_id ||
        payment?.gateway_payment_id ||
        payment?.payment_id ||
        '',
    ).trim(),
    orderId: String(
      entity?.order_id ||
        info?.cashfree_order_id ||
        info?.gateway_order_id ||
        info?.razorpay_order_id ||
        payment?.order_id ||
        '',
    ).trim(),
    bank: String(entity?.bank || '').trim(),
    bankTransactionId: String(entity?.acquirer_data?.bank_transaction_id || '').trim(),
  };
};

/** True when the receipt total is unexplained by the fee lines we could read. */
export const receiptBreakdownIsIncomplete = (breakdown) => {
  if (!breakdown) return false;
  if (breakdown.packageVisit) {
    return rupeesToPaise(breakdown.gstAmount) === 0 && rupeesToPaise(breakdown.consultationFee) > 0;
  }
  const extras =
    breakdown.platformFee +
    breakdown.convenienceFee +
    breakdown.gstAmount +
    breakdown.discount +
    breakdown.administrativeCharges +
    breakdown.digitalReportAccess;
  return rupeesToPaise(extras) === 0 && rupeesToPaise(breakdown.totalPaid) !== rupeesToPaise(breakdown.consultationFee);
};

/** A line with no paise is not a charge. GST of ₹0.18 must still appear. */
const showsOnBill = (amount) => rupeesToPaise(amount) !== 0;

export const buildConsultationReceiptBillRows = (breakdown) => {
  if (!breakdown) return [];
  const rows = [];
  const push = (key, label, amount, effect = 'add') => {
    if (!showsOnBill(amount)) return;
    rows.push({ key, label, amount, effect });
  };

  const usableApiLines = (breakdown.apiLines || []).filter((line) => showsOnBill(line.amount));
  if (usableApiLines.length) {
    usableApiLines.forEach((line) => {
      let label = line.label;
      if (line.key === 'gst' || /^gst$/i.test(line.label)) label = percentLabel(label, breakdown.gstPercent);
      if (line.key === 'platform_fee' || /platform/i.test(line.label)) {
        label = percentLabel(label, breakdown.platformFeePercent);
      }
      if (line.key === 'coupon_discount' && breakdown.couponCode && !breakdown.couponCode.includes(' ')) {
        label = `${label} (${breakdown.couponCode})`;
      }
      rows.push({ key: line.key || label, label, amount: line.amount, effect: line.effect });
    });
    const hasKey = (...keys) =>
      rows.some((row) => keys.includes(row.key) || keys.some((key) => row.key === key));
    if (!hasKey('consultation_fee', 'consultation_fees')) {
      push('consultation_fee', 'Consultation fee', breakdown.consultationFee);
    }
    if (!hasKey('coupon_discount', 'discount')) {
      const discountLabel = breakdown.couponCode
        ? `Coupon discount (${breakdown.couponCode})`
        : 'Coupon discount';
      push('coupon_discount', discountLabel, breakdown.discount, 'subtract');
    }
    if (!hasKey('platform_fee', 'platform')) {
      push('platform_fee', percentLabel('Platform fee', breakdown.platformFeePercent), breakdown.platformFee);
    }
    if (!hasKey('convenience', 'convenience_fee')) {
      push('convenience', 'Convenience fee', breakdown.convenienceFee);
    }
    if (!hasKey('gst', 'gst_amount')) {
      push('gst', percentLabel('GST', breakdown.gstPercent), breakdown.gstAmount);
    }
    if (!hasKey('administrative_charges')) {
      push('administrative_charges', 'Administrative charges', breakdown.administrativeCharges);
    }
    if (!hasKey('digital_report_access')) {
      push('digital_report_access', 'Digital report access', breakdown.digitalReportAccess);
    }
  } else {
    push('consultation_fee', 'Consultation fee', breakdown.consultationFee);
    const discountLabel = breakdown.couponCode
      ? `Coupon discount (${breakdown.couponCode})`
      : 'Coupon discount';
    push('coupon_discount', discountLabel, breakdown.discount, 'subtract');
    push(
      'platform_fee',
      percentLabel('Platform fee', breakdown.platformFeePercent),
      breakdown.platformFee,
    );
    push('convenience', 'Convenience fee', breakdown.convenienceFee);
    push('gst', percentLabel('GST', breakdown.gstPercent), breakdown.gstAmount);
    push('administrative_charges', 'Administrative charges', breakdown.administrativeCharges);
    push('digital_report_access', 'Digital report access', breakdown.digitalReportAccess);
  }

  const alreadyHasWallet = rows.some((row) => /wallet/i.test(row.key) || /wallet/i.test(row.label));
  if (
    !alreadyHasWallet &&
    breakdown.walletAmount > 0 &&
    rupeesToPaise(breakdown.walletAmount) !== rupeesToPaise(breakdown.totalPaid)
  ) {
    push('wallet', 'Wallet', breakdown.walletAmount, 'subtract');
  }

  return rows;
};
