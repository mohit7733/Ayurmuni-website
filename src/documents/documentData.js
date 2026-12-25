// Data builders for the app's designed documents: consultation receipt
// (utils/buildConsultationDocumentPdf.ts createMedicalReceiptPdfBytes) and prescription
// (utils/prescriptionPdfBuilder.ts buildPrescriptionPdfFromData). They return the structured input
// that documentHtml.renderDocumentHtml turns into a print-ready page.
import { formatConsultationAmount } from '../home/catalog';
import { SUPPORT_PHONE_DISPLAY } from '../site/support';
import { getConsultationPaymentSource } from '../utils/doctorSlipUtils';
import {
  buildConsultationReceiptBillRows,
  parseConsultationReceiptBreakdown,
} from '../utils/consultationReceiptUtils';
import { formatConsultationId, formatPrescriptionId, pickBookingCode } from '../utils/formatDisplayId';
import { readInvoiceCode } from './invoiceCode';
import {
  formatIssuedLabel,
  getAllergiesList,
  getClinicalAdvisory,
  getConcernText,
  getDiagnosisText,
  getDietAdvice,
  getDoctorLocationLine,
  getDoList,
  getDontList,
  getFamilyHistoryText,
  getFollowUpInfo,
  getGynaecologicalLines,
  getMedicineItems,
  getMedicineQuantity,
  getMedicineScheduleChips,
  getPastIllnessText,
  getPaymentAmount,
  getPersonalHistoryLines,
  getRecommendedCarePlans,
  getRecommendedDietPlans,
  getSuggestionList,
  getSymptomDescription,
  normalizePrescriptionPayload,
  parseAmount,
} from '../utils/prescriptionDetailUtils';

/** @typedef {{ title: string, lines: string[] }} AddressBlock */
/** @typedef {object} StructuredDocumentInput */

export const pick = (...values) => {
  for (const value of values) {
    if (value == null) continue;
    const text = String(value).trim();
    if (text && text !== 'null' && text !== 'undefined') return text;
  }
  return '';
};

const PAYMENT_DATE_KEYS = [
  'paid_at',
  'payment_paid_at',
  'payment_time',
  'payment_date',
  'payment_completed_at',
  'payment_completion_time',
  'captured_at',
  'purchased_at',
  'purchase_date',
  'created_at',
];

const dateOn = (node, keys = PAYMENT_DATE_KEYS) => {
  if (!node || typeof node !== 'object') return '';
  for (const key of keys) {
    const value = node[key];
    if (value == null || typeof value === 'object') continue;
    const text = String(value).trim();
    if (text && text !== 'null' && text !== 'undefined') return text;
  }
  return '';
};

const PACKAGE_BOOKED_KEYS = [
  'booked_at',
  'booked_on',
  'booking_date',
  'booking_time',
  'purchased_at',
  'paid_at',
  'created_at',
  'starts_at',
];

/** Day the payment was completed. The visit date on `receipt.date` is not the invoice date. */
export const consultationInvoiceDate = (receipt) => {
  const payment = receipt?.payment && typeof receipt.payment === 'object' ? receipt.payment : null;
  const info =
    receipt?.payment_information && typeof receipt.payment_information === 'object'
      ? receipt.payment_information
      : null;
  const entity = info?.payload?.payment?.entity || info?.payment?.entity || null;
  const plan = receipt?.package && typeof receipt.package === 'object' ? receipt.package : null;
  const booked = dateOn(plan, PACKAGE_BOOKED_KEYS);
  if (booked) return booked;
  const nodes = [payment, info, info?.payment, info?.order, entity, info?.payload?.payment, info?.payload?.order, receipt];
  for (const node of nodes) {
    const found = dateOn(node);
    if (found) return found;
  }
  const history = Array.isArray(payment?.history) ? payment.history : [];
  const paidStep = history.find((row) => String(row?.status || '').toLowerCase() === 'paid') || history[0];
  return dateOn(paidStep, ['paid_at', 'at', 'created_at']);
};

export const money = (value) => {
  if (value == null || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  if (Math.round(Math.abs(num) * 100) === 0) return '';
  const sign = num < 0 ? '-' : '';
  return `${sign}${Math.abs(num).toFixed(2)}`;
};

const joinAddress = (address) => {
  if (!address || typeof address !== 'object') {
    return typeof address === 'string' ? address.trim() : '';
  }
  return [
    address.address_line_1,
    address.address_line_2,
    address.line1,
    address.line2,
    address.street,
    address.city,
    address.state,
    address.zipcode,
    address.pincode,
    address.postal_code,
    address.country,
  ]
    .map((part) => (part != null ? String(part).trim() : ''))
    .filter(Boolean)
    .join(', ');
};

/** Same seller block as the order invoice (used when the API omits wellness fields). */
export const INVOICE_SELLER_FALLBACK = {
  wellness_name: 'TruIndya Wellness Private Limited',
  company_name: 'TruIndya Wellness Private Limited',
  seller_address:
    '3rd Floor, Tower 3A, DLF Corporate Greens, Sector 74A, Gurugram 122004, Haryana, India.',
  seller_phone: SUPPORT_PHONE_DISPLAY,
  gstin: '',
  company_email: 'https://ayurmuni.com/',
};

export const mergeWithInvoiceSellerDefaults = (source) => ({
  ...INVOICE_SELLER_FALLBACK,
  ...source,
  wellness: source?.wellness ??
    source?.wellness_info ??
    source?.seller ?? {
      name: INVOICE_SELLER_FALLBACK.wellness_name,
      company_name: INVOICE_SELLER_FALLBACK.company_name,
      address: INVOICE_SELLER_FALLBACK.seller_address,
      phone: INVOICE_SELLER_FALLBACK.seller_phone,
      gstin: INVOICE_SELLER_FALLBACK.gstin,
      email: INVOICE_SELLER_FALLBACK.company_email,
    },
});

export const INVOICE_DECLARATION = [
  '1. All claims, if any, for shortages or damages must be reported to customer service on the day of delivery through the contact us page on the web store.',
  '2. All Disputes are subject to Maharashtra (27) jurisdiction only.',
];

export const INVOICE_FOOTER = 'This is a computer generated Invoice';

/** Brand line printed on every payment document. The legal seller stays the company below it. */
export const RECEIPT_BRAND = 'AyurMuni';

const INVOICE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Unix seconds (Razorpay created_at) or milliseconds. A plain number is not a calendar date. */
const dateFromClock = (value) => {
  if (value instanceof Date) return value;
  const raw = String(value ?? '').trim();
  if (/^\d{10}$/.test(raw)) return new Date(Number(raw) * 1000);
  if (/^\d{13}$/.test(raw)) return new Date(Number(raw));
  return new Date(value);
};

/** 23-Nov-2026. Strings that are already in that shape are kept. */
export const formatInvoiceDate = (value) => {
  if (value == null || value === '') return '';
  const raw = value instanceof Date ? '' : String(value).trim();
  if (/^\d{1,2}-[A-Za-z]{3}-\d{4}$/.test(raw)) return raw;
  const date = dateFromClock(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getDate()).padStart(2, '0')}-${INVOICE_MONTHS[date.getMonth()]}-${date.getFullYear()}`;
};

export const buildWellnessFromBlock = (source, options = {}) => {
  const merged = mergeWithInvoiceSellerDefaults(source);
  const wellness =
    merged.wellness ?? merged.wellness_info ?? merged.seller ?? merged.vendor ?? merged.company ?? merged.clinic ?? {};
  const name = pick(
    wellness?.name,
    wellness?.company_name,
    wellness?.wellness_name,
    wellness?.business_name,
    merged?.wellness_name,
    merged?.company_name,
    merged?.seller_name,
    merged?.vendor_name,
    INVOICE_SELLER_FALLBACK.wellness_name,
  );
  const address = joinAddress(wellness?.address ?? merged?.seller_address ?? merged?.company_address ?? wellness);
  const phone = pick(
    wellness?.phone,
    wellness?.phone_number,
    wellness?.tel,
    merged?.seller_phone,
    merged?.company_phone,
    INVOICE_SELLER_FALLBACK.seller_phone,
  );
  const gstin = pick(
    wellness?.gstin,
    wellness?.gst_number,
    wellness?.gst_no,
    merged?.gstin,
    merged?.gst_number,
    INVOICE_SELLER_FALLBACK.gstin,
  );
  const email = pick(wellness?.email, merged?.seller_email, merged?.company_email, INVOICE_SELLER_FALLBACK.company_email);
  const gstinText = gstin && !/^gstin$/i.test(gstin) ? gstin : '';
  const lines = [name];
  if (address) lines.push(address);
  if (phone) lines.push(`${options.phoneLabel || 'Tel'}: ${phone}`);
  if (gstinText) lines.push(`GSTIN: ${gstinText}`);
  else if (options.showEmptyGstin) lines.push('GSTIN:');
  if (email && !/^https?:\/\//i.test(email)) lines.push(email);
  return { title: options.title || 'From', lines };
};

/** Seller block used by every tax invoice (product, diet, consultation). */
export const invoiceSellerBlock = (source) => {
  const block = buildWellnessFromBlock(source, { title: 'Sender:', phoneLabel: 'T' });
  const lines = block.lines || [];
  if (lines[0] === RECEIPT_BRAND) return block;
  return { ...block, lines: [RECEIPT_BRAND, ...lines] };
};

export const buildBillToBlock = (source) => {
  const patient = source?.patient ?? source?.billing_address ?? source?.customer ?? source?.user ?? {};
  const name = pick(
    source?.patient_name,
    patient?.patient_name,
    patient?.name,
    patient?.full_name,
    source?.customer_name,
    source?.billing_name,
  );
  const address = joinAddress(
    patient?.address ?? patient?.billing_address ?? source?.billing_address ?? source?.patient_address,
  );
  const phone = pick(patient?.phone_number, patient?.phone, source?.patient_phone, source?.billing_phone);
  const email = pick(patient?.email, source?.patient_email);
  const lines = [name || '-'];
  if (address) lines.push(address);
  if (phone) lines.push(`Phone: ${phone}`);
  if (email) lines.push(`Email: ${email}`);
  return { title: 'Bill To', lines };
};

export const buildShipToBlock = (source) => {
  const ship = source?.ship_to ?? source?.shipping_address ?? source?.delivery_address ?? null;
  const hospitalName = pick(source?.hospital_name, source?.clinic_name, source?.clinic?.name, ship?.name);
  const address = joinAddress(ship ?? source?.clinic_address ?? source?.hospital_address);
  const lines = [hospitalName, address].filter(Boolean);
  if (!lines.length) return null;
  return { title: ship?.title ? String(ship.title) : 'Ship To', lines };
};

const buildPatientShipTo = (patient) => {
  if (!patient) return null;
  const name = pick(patient?.patient_name, patient?.name);
  const address =
    typeof patient?.address === 'string'
      ? patient.address
      : [patient?.address?.address_line_1, patient?.address?.city, patient?.address?.state, patient?.pincode]
          .filter(Boolean)
          .join(', ');
  const lines = [name, address].filter(Boolean);
  return lines.length ? { title: 'Ship To', lines } : null;
};

const shownMoney = (value) => {
  const text = money(value);
  return text === '' || text === '-' ? '0.00' : text;
};

const isGstBillRow = (row) => {
  const key = String(row?.key || '');
  const label = String(row?.label || '');
  return /^(gst|igst|cgst|sgst|ugst)(_amount)?$/i.test(key) || /^(gst|igst|cgst|sgst|ugst)\b/i.test(label);
};

const isPackageCoverRow = (row) =>
  row?.key === 'package' || /covered by package|package cover/i.test(String(row?.label || row?.description || ''));

export const taxRateLabel = (percent) => {
  const n = Number(percent);
  if (!(n > 0)) return '-';
  const rounded = Math.round(n * 100) / 100;
  const shown = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${shown}%`;
};

/** GST is not part of the item amount. The tax table under the items shows it once. */
const consultationSupplyLines = (billRows, gstAmount) => {
  const supply = billRows.filter((row) => !isGstBillRow(row) && !isPackageCoverRow(row));
  const gstFromRows = billRows.filter(isGstBillRow).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const gstTotal = gstFromRows || gstAmount || 0;
  return {
    gstTotal,
    rows: supply.map((row, index) => {
      const signed = row.effect === 'subtract' ? -Number(row.amount) : Number(row.amount);
      return {
        sno: index + 1,
        description: row.description,
        qty: 1,
        rate: shownMoney(signed),
        taxableValue: shownMoney(signed),
        total: shownMoney(signed),
      };
    }),
  };
};

/** Consultation receipt (MedicalReceipt page). */
const isConsultationFeeRow = (row) =>
  row?.key === 'consultation_fee' || row?.key === 'consultation_fees' || row?.key === 'consultation';

export const buildReceiptDocument = (receipt) => {
  const doctorName = pick(receipt?.info?.doctor_name, receipt?.doctor_name);
  const breakdown = parseConsultationReceiptBreakdown(receipt);
  const { consultationFee, platformFee, gstAmount, discount, convenienceFee } = breakdown;
  const adminFee = breakdown.administrativeCharges || 0;
  const digitalFee = breakdown.digitalReportAccess || 0;

  const billRows = buildConsultationReceiptBillRows(breakdown).map((row) => ({
    ...row,
    description: isConsultationFeeRow(row) ? 'Online Consultation' : row.label,
  }));
  const supply = consultationSupplyLines(billRows, gstAmount);
  const lineItems = supply.rows;
  const taxableSum = lineItems.reduce((sum, row) => sum + (Number(row.taxableValue) || 0), 0);
  const invoiceTotal = Math.round((taxableSum + (supply.gstTotal || 0)) * 100) / 100;
  const grandTotal = breakdown.packageVisit
    ? invoiceTotal
    : breakdown.apiAmount != null
      ? breakdown.apiAmount
      : consultationFee - discount + platformFee + convenienceFee + gstAmount + adminFee + digitalFee;
  const patient = receipt?.patient ?? {};
  const invoiceCode = readInvoiceCode(receipt);
  const paymentSourceLine = getConsultationPaymentSource(receipt).line;
  const status = breakdown.paymentStatus
    ? breakdown.paymentStatus.charAt(0).toUpperCase() + breakdown.paymentStatus.slice(1)
    : '';

  const billTo = buildBillToBlock({
    ...receipt,
    patient_name: receipt?.patient_name || receipt?.patient?.name,
    patient,
  });
  return {
    variant: 'invoice',
    brand: RECEIPT_BRAND,
    documentHeading: 'INVOICE',
    from: invoiceSellerBlock(mergeWithInvoiceSellerDefaults(receipt)),
    billTo,
    shipTo: null,
    leftMeta: [
      {
        label: 'Invoice Date',
        value: formatInvoiceDate(consultationInvoiceDate(receipt)) || '-',
      },
      ...(invoiceCode ? [{ label: 'Invoice Code', value: invoiceCode }] : []),
      ...(breakdown.paymentId ? [{ label: 'Payment ID', value: breakdown.paymentId }] : []),
      ...(breakdown.orderId ? [{ label: 'Order ID', value: breakdown.orderId }] : []),
    ],
    rightMeta: [
      {
        label: pickBookingCode(receipt) ? 'Booking ID' : 'Consultation No',
        value: pickBookingCode(receipt) || formatConsultationId(receipt?.consultation_id),
      },
      { label: 'Doctor', value: doctorName || '-' },
      { label: 'Payment Method', value: breakdown.paymentMethod || '-' },
      ...(breakdown.packageName ? [{ label: 'Package', value: breakdown.packageName }] : []),
      ...(breakdown.packageId ? [{ label: 'Package ID', value: breakdown.packageId }] : []),
      ...(paymentSourceLine ? [{ label: 'Payment source', value: paymentSourceLine }] : []),
      ...(status ? [{ label: 'Payment Status', value: status }] : []),
      ...(breakdown.bank ? [{ label: 'Bank', value: breakdown.bank }] : []),
      ...(breakdown.bankTransactionId ? [{ label: 'Bank Txn ID', value: breakdown.bankTransactionId }] : []),
    ],
    lineItems,
    totals: [
      { label: 'Qty', value: String(lineItems.length) },
      { label: 'Rate', value: '-' },
      { label: 'Taxable', value: shownMoney(taxableSum) },
      { label: 'Amount', value: shownMoney(taxableSum) },
    ],
    taxBreakdown: [
      { type: 'IGST', rate: taxRateLabel(breakdown.gstPercent), amount: shownMoney(supply.gstTotal) },
    ],
    grandTotal: shownMoney(grandTotal),
    amountDue: breakdown.packageVisit ? '0.00' : '',
    showSignature: false,
    hideDeclaration: true,
    leftMetaTitle: 'Invoice Details-',
    footerNote: INVOICE_FOOTER,
  };
};

const PRESCRIPTION_COLUMNS = [
  { key: 'sno', label: 'S.No', width: 8 },
  { key: 'description', label: 'Prescribed Medicine', width: 46 },
  { key: 'qty', label: 'Qty', width: 10, numeric: true },
  { key: 'directions', label: 'Directions', width: 36 },
];

const buildMedicineRow = (med, index) => {
  const name = pick(med?.medicine_name, med?.name, med?.product_name, med?.title) || `Medicine ${index + 1}`;
  const subtitle = pick(med?.product_name, med?.description, med?.brand_name, med?.composition);
  const subtitleLine = subtitle && subtitle.toLowerCase() !== name.toLowerCase() ? ` (${subtitle})` : '';
  const schedule = (getMedicineScheduleChips(med) || []).map((chip) => `${chip.caption}: ${chip.label}`).join(', ');
  const instruction = pick(med?.instruction, med?.instructions, med?.notes, med?.advice);
  const qty = getMedicineQuantity(med);
  return {
    sno: index + 1,
    description: `${name}${subtitleLine}`,
    qty: String(qty),
    directions: [schedule, instruction].filter(Boolean).join(' | ') || '-',
  };
};

const pushSection = (sections, title, lines, bullet = false) => {
  const filtered = (lines || []).map((line) => String(line).trim()).filter(Boolean);
  if (filtered.length) sections.push({ title, lines: filtered, bullet });
};

const buildPaymentMeta = (data, appointment) => {
  const method = pick(data?.payment?.payment_method, data?.payment?.mode, appointment?.payment?.payment_method);
  const status = pick(data?.payment?.payment_status, data?.payment?.status, appointment?.payment?.payment_status);
  const parts = [method ? `Method: ${method}` : '', status ? `Status: ${status}` : ''].filter(Boolean);
  return parts.join(' - ') || '-';
};

/** Full prescription document (PrescriptionDetail page), mirrors the app's prescription PDF. */
export const buildPrescriptionDocument = (data) => {
  const normalized = normalizePrescriptionPayload(data);
  const prescription = normalized.prescription;
  const doctor = normalized.doctor ?? data?.doctor ?? {};
  const patient = normalized.patient ?? data?.patient ?? {};
  const appointment = normalized.appointment ?? data?.appointment ?? {};

  const doctorName = pick(doctor?.doctor_name, doctor?.name, doctor?.full_name, data?.info?.doctor_name);
  const specialization = Array.isArray(doctor?.doctor_specialization)
    ? doctor.doctor_specialization.join(', ')
    : pick(doctor?.doctor_specialization, doctor?.specialization);

  const rows = getMedicineItems(prescription).map(buildMedicineRow);
  const lineItems = rows.length
    ? rows
    : [{ sno: 1, description: 'No medicines prescribed', qty: '-', directions: '-' }];

  const concernText = getConcernText(data);
  const diagnosisText = getDiagnosisText(prescription);
  const symptomText = getSymptomDescription(prescription);
  const chiefComplaint = symptomText || concernText;
  const appointmentNotes = pick(appointment?.appointment_notes, data?.appointment_notes);
  const followUp = getFollowUpInfo(prescription, appointment);
  const dietPlans = getRecommendedDietPlans(data);
  const doctorLocation = getDoctorLocationLine(doctor);
  const doItems = getDoList(prescription);
  const dontItems = getDontList(prescription);

  const sections = [];
  const clinicalLines = [
    chiefComplaint ? `Chief Complaint: ${chiefComplaint}` : '',
    ...getAllergiesList(prescription).map((item) => `Allergies: ${item}`),
    getPastIllnessText(prescription) ? `Past Illness: ${getPastIllnessText(prescription)}` : '',
    getFamilyHistoryText(prescription) ? `Family History: ${getFamilyHistoryText(prescription)}` : '',
    ...getPersonalHistoryLines(prescription).map((item) => `Personal History: ${item}`),
    ...getGynaecologicalLines(prescription).map((item) => `Gynaecological History: ${item}`),
    getClinicalAdvisory(prescription),
  ].filter(Boolean);
  pushSection(sections, 'Clinical Findings', clinicalLines);
  if (diagnosisText && diagnosisText.toLowerCase() !== chiefComplaint.toLowerCase()) {
    pushSection(sections, 'Diagnosis & Advice', [diagnosisText]);
  }
  if (appointmentNotes) pushSection(sections, 'Notes', [appointmentNotes]);
  const dietLines = [
    ...(dietPlans || []).map((plan) =>
      [
        pick(plan?.name, plan?.title, plan?.diet_name) || 'Diet Plan',
        plan?.avg_daily_calories != null ? `~${Math.round(Number(plan.avg_daily_calories))} kcal/day` : '',
        plan?.meals_per_day != null ? `${plan.meals_per_day} meals/day` : '',
      ]
        .filter(Boolean)
        .join(' - '),
    ),
    ...getDietAdvice(prescription),
  ];
  pushSection(sections, 'Recommended Diet', dietLines, true);
  pushSection(
    sections,
    'Recommended Care Plans',
    getRecommendedCarePlans(data).map((plan) => {
      const price = Number(plan?.selling_price ?? plan?.price);
      return [
        pick(plan?.name, plan?.title) || 'Care Plan',
        plan?.category_name || '',
        Number.isFinite(price) && price > 0 ? 'Rs ' + price.toFixed(2) : '',
      ]
        .filter(Boolean)
        .join(' - ');
    }),
    true,
  );
  pushSection(
    sections,
    'Lifestyle Guidelines',
    [...doItems.map((item) => `Do's: ${item}`), ...dontItems.map((item) => `Don'ts: ${item}`)],
  );
  pushSection(sections, 'Additional Instructions', getSuggestionList(prescription), true);
  if (followUp?.hasContent) {
    pushSection(
      sections,
      'Follow-up',
      [
        followUp.dateLabel ? `Date: ${followUp.dateLabel}` : '',
        followUp.reason ? `Reason: ${followUp.reason}` : '',
        followUp.notes ? `Notes: ${followUp.notes}` : '',
        followUp.status ? `Status: ${followUp.status}` : '',
      ].filter(Boolean),
    );
  }
  const phone = pick(doctor?.phone, doctor?.mobile, doctor?.contact_number);
  pushSection(
    sections,
    'Prescribing Physician',
    [
      doctorName || 'Doctor',
      specialization ? `Specialization: ${specialization}` : '',
      doctorLocation ? `Location: ${doctorLocation}` : '',
      phone ? `Phone: ${phone}` : '',
      doctor?.email ? `Email: ${doctor.email}` : '',
    ].filter(Boolean),
  );

  const paymentAmount = parseAmount(getPaymentAmount(data));
  // if (paymentAmount != null) {
  //   pushSection(sections, 'Consultation amount', [formatConsultationAmount(paymentAmount)]);
  // }

  const billTo = buildBillToBlock({
    ...data,
    patient_name: pick(patient?.patient_name, patient?.name),
    patient,
  });
  const demographics = [
    patient?.age != null ? `Age ${patient.age}` : '',
    patient?.gender ? String(patient.gender) : '',
    patient?.relation ? String(patient.relation) : '',
  ]
    .filter(Boolean)
    .join(' - ');
  if (demographics) billTo.lines.splice(1, 0, demographics);

  return {
    documentHeading: 'PRESCRIPTION',
    from: buildWellnessFromBlock(mergeWithInvoiceSellerDefaults(data)),
    billTo,
    shipTo:
      buildShipToBlock({ ...data, delivery_address: patient?.address ?? patient?.delivery_address, patient }) ??
      buildPatientShipTo(patient),
    leftMeta: [
      {
        label: 'Issued Date',
        value:
          formatIssuedLabel(
            pick(
              appointment?.appointment_date,
              appointment?.date,
              prescription?.issued_on,
              prescription?.created_at,
              normalized.issuedOn,
            ),
          ) || '-',
      },
      {
        label: 'Prescription Code',
        value: formatPrescriptionId(pick(prescription?.prescription_code, prescription?.id, normalized.prescriptionId)),
      },
      { label: 'Payment', value: buildPaymentMeta(data, appointment) },
    ],
    rightMeta: [
      {
        label: pickBookingCode(appointment) ? 'Booking ID' : 'Consultation No',
        value:
          pickBookingCode(appointment) ||
          formatConsultationId(pick(appointment?.consultation_id, normalized.consultationId, appointment?.id)),
      },
      { label: 'Doctor', value: doctorName || '-' },
      { label: 'Specialization', value: specialization || '-' },
    ],
    columns: PRESCRIPTION_COLUMNS,
    tableTitle: 'Prescribed Medicines',
    hideTotals: true,
    lineItems,
    sections,
    signatoryFor: doctorName || 'Doctor',
    showSignature: true,
    hideDeclaration: true,
    footerNote: 'This is a computer generated Prescription.',
  };
};
