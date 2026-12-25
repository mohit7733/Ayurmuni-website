const DEFAULT_RX_VALIDITY_DAYS = 30;

/** Whole rupees without .00; blank when 0. */
const plainMoney = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  const cents = Math.round(Math.abs(n) * 100);
  if (cents === 0) return '';
  if (cents % 100 === 0) return String(Math.round(n));
  return String(Number(n.toFixed(2)));
};

const parseDurationDays = (value) => {
  if (value == null) return 0;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return 0;
  const num = Number.parseFloat(raw);
  if (/week/.test(raw) && Number.isFinite(num)) return Math.round(num * 7);
  if (/month/.test(raw) && Number.isFinite(num)) return Math.round(num * 30);
  if (Number.isFinite(num)) return Math.round(num);
  return 0;
};

export const getPrescriptionExpiry = (prescription, issuedOn, medicines = []) => {
  const explicit =
    prescription?.expiry_date ||
    prescription?.valid_until ||
    prescription?.valid_till ||
    prescription?.expires_at ||
    prescription?.validity_date ||
    null;
  const issued = issuedOn ? new Date(issuedOn) : null;
  const issuedValid = issued && !Number.isNaN(issued.getTime());

  let expiresAt = explicit ? new Date(explicit) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) expiresAt = null;

  if (!expiresAt && issuedValid) {
    const durationDays = medicines.reduce((max, item) => {
      const days = parseDurationDays(item?.duration ?? item?.days ?? item?.no_of_days);
      return Math.max(max, days);
    }, 0);
    const days = Math.max(DEFAULT_RX_VALIDITY_DAYS, durationDays);
    expiresAt = new Date(issued);
    expiresAt.setDate(expiresAt.getDate() + days);
  }

  if (!expiresAt) {
    return { label: '', expired: false, daysLeft: null, date: null };
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfExpiry = new Date(expiresAt.getFullYear(), expiresAt.getMonth(), expiresAt.getDate()).getTime();
  const daysLeft = Math.round((startOfExpiry - startOfToday) / 86400000);
  return {
    date: expiresAt,
    label: formatIssuedLabel(expiresAt),
    expired: daysLeft < 0,
    daysLeft,
  };
};

export const formatIssuedLabel = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const hasPrescriptionItems = (consultation) =>
  Array.isArray(consultation?.prescription?.items) &&
  consultation.prescription.items.length > 0;

export const hasPrescribedData = (consultation) => {
  const rx = consultation?.prescription;
  if (!rx || typeof rx !== 'object') return false;
  if (hasPrescriptionItems(consultation)) return true;
  const textFields = [
    rx.symptom_description,
    rx.history_of_past_illness,
    rx.allergies,
    rx.family_history,
    rx.clinical_notes,
    rx.diagnosis_advice,
    rx.diet_advice,
    rx.dietary_advice,
    rx.follow_up?.date,
    rx.follow_up?.reason,
  ];
  if (textFields.some((value) => typeof value === 'string' && value.trim().length > 0)) {
    return true;
  }
  const listFields = [
    rx.diet,
    rx.dos,
    rx.donts,
    rx["do's"],
    rx["don'ts"],
    rx.suggestions,
    rx.do_and_dont?.dos,
    rx.do_and_dont?.donts,
    rx.lifestyle?.["do's"],
    rx.lifestyle?.["don'ts"],
    rx.lifestyle?.diet,
  ];
  return listFields.some((value) => {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'string') return value.trim().length > 0;
    return false;
  });
};

/** Always show India — city/state are not displayed for doctors. */
export const getDoctorLocationLine = () => 'India';

export const asAdviceList = (value) => {
  if (value == null) return [];
  if (typeof value === 'string') {
    return value
      .split(/\n|•|;|\|/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item == null) return '';
        if (typeof item === 'string' || typeof item === 'number') return String(item).trim();
        return String(
          item.name ??
            item.title ??
            item.text ??
            item.advice ??
            item.instruction ??
            item.description ??
            '',
        ).trim();
      })
      .filter(Boolean);
  }
  if (typeof value === 'object') {
    return asAdviceList(
      value.items ?? value.list ?? value.values ?? value.advice ?? value.text ?? null,
    );
  }
  return [];
};

export const getPrescriptionRoot = (payload) => {
  if (!payload || typeof payload !== 'object') return null;
  return (
    payload.prescription ||
    payload.appointment?.prescription ||
    payload.data?.prescription ||
    null
  );
};

export const normalizePrescriptionPayload = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return {
      appointmentId: null,
      consultationId: null,
      prescriptionId: null,
      doctor: null,
      patient: null,
      appointment: null,
      prescription: null,
      issuedOn: null,
      status: null,
    };
  }

  const isSlipItem = !!raw.prescription || !!raw.appointment_date || !!raw.consultation_id;
  const appointment = raw.appointment || (isSlipItem ? raw : null);
  const doctor = raw.doctor || null;
  const patient = appointment?.patient || raw.patient || raw.appointment?.patient || null;
  const prescription = getPrescriptionRoot(raw) || getPrescriptionRoot(appointment);
  const appointmentId =
    String(appointment?.appointment_id || raw.appointment_id || appointment?.id || '').trim() ||
    null;
  const consultationId =
    String(appointment?.consultation_id || raw.consultation_id || '').trim() || null;

  return {
    appointmentId,
    consultationId,
    prescriptionId:
      String(
        prescription?.id ||
          prescription?.prescription_id ||
          raw?.prescription_id ||
          raw?.id ||
          '',
      ).trim() || null,
    doctor,
    patient,
    appointment: appointment || raw,
    prescription,
    issuedOn:
      appointment?.appointment_date ||
      raw.appointment_date ||
      raw.date ||
      prescription?.issued_on ||
      prescription?.created_at ||
      null,
    status: appointment?.appointment_status || raw.appointment_status || prescription?.status || null,
  };
};

export const getMedicineItems = (prescription) => {
  if (!prescription) return [];
  if (Array.isArray(prescription.items)) return prescription.items;
  if (Array.isArray(prescription.medicines)) return prescription.medicines;
  if (Array.isArray(prescription.medicine_items)) return prescription.medicine_items;
  if (Array.isArray(prescription.prescribed_medicines)) return prescription.prescribed_medicines;
  return [];
};

const isBareNumber = (value) => /^\d+(\.\d+)?$/.test(value.trim());

export const formatMedicineDosage = (value) => {
  if (value == null || String(value).trim() === '') return '';
  const raw = String(value).trim();
  if (!isBareNumber(raw)) return raw;
  return `${raw} mg`;
};

export const formatMedicineFrequency = (value) => {
  if (value == null || String(value).trim() === '') return '';
  const raw = String(value).trim();
  const lower = raw.toLowerCase();
  if (lower.includes('day') || lower.includes('time') || lower.includes('hour') || lower.includes('/')) {
    return raw;
  }
  if (isBareNumber(raw)) {
    const n = Number(raw);
    return n === 1 ? '1 time / day' : `${n} times / day`;
  }
  return raw;
};

export const formatMedicineDuration = (value) => {
  if (value == null || String(value).trim() === '') return '';
  const raw = String(value).trim();
  const lower = raw.toLowerCase();
  if (lower.includes('day') || lower.includes('week') || lower.includes('month')) return raw;
  if (isBareNumber(raw)) {
    const n = Number(raw);
    return n === 1 ? '1 day' : `${n} days`;
  }
  return raw;
};

/** Display label for prescribed quantity (supports common API aliases + unit). */
export const resolveMedicineQuantityLabel = (medicine) => {
  if (!medicine || typeof medicine !== 'object') return '';
  const unit = String(
    medicine.quantity_unit ||
      medicine.qty_unit ||
      medicine.unit ||
      medicine.form ||
      medicine.variant?.unit ||
      '',
  ).trim();
  const candidates = [
    medicine.quantity,
    medicine.qty,
    medicine.prescribed_quantity,
    medicine.doctor_quantity,
    medicine.prescription_quantity,
    medicine.total_quantity,
    medicine.medicine_quantity,
    medicine.no_of_units,
    medicine.units,
    medicine.variant?.quantity,
    medicine.variant?.prescribed_quantity,
    medicine.product?.quantity,
  ];
  for (const value of candidates) {
    if (value == null) continue;
    if (typeof value === 'object') {
      const n = value.value ?? value.qty ?? value.quantity;
      const u = String(value.unit ?? value.units ?? unit).trim();
      if (n == null || String(n).trim() === '') continue;
      const text = String(n).trim();
      if (u && !text.toLowerCase().includes(u.toLowerCase())) return `${text} ${u}`;
      return text;
    }
    const text = String(value).trim();
    if (!text) continue;
    if (unit && isBareNumber(text) && !text.toLowerCase().includes(unit.toLowerCase())) {
      return `${text} ${unit}`;
    }
    return text;
  }
  return '';
};

export const getMedicineScheduleChips = (medicine) => {
  if (!medicine || typeof medicine !== 'object') return [];
  const chips = [];
  const dosage = formatMedicineDosage(medicine.dosage);
  if (dosage) chips.push({ key: 'dose', caption: 'Dose', label: dosage });
  const frequency = formatMedicineFrequency(medicine.frequency);
  if (frequency) chips.push({ key: 'freq', caption: 'Frequency', label: frequency });
  const duration = formatMedicineDuration(medicine.duration);
  if (duration) chips.push({ key: 'dur', caption: 'Duration', label: duration });
  const quantity =
    resolveMedicineQuantityLabel(medicine) ||
    (chips.length ? String(getMedicineQuantity(medicine)) : '');
  if (quantity) chips.push({ key: 'qty', caption: 'Quantity', label: quantity });
  return chips;
};

/** "Rs 1,299.00" / "199" / 199 become a number; empty or invalid gives null. */
export const parseAmount = (value) => {
  if (value == null || typeof value === 'boolean') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
};

const NESTED_PRICE_KEYS = ['variant', 'product_variant', 'product', 'medicine', 'inventory', 'pricing'];
const SELLING_KEYS = [
  'selling_price',
  'sale_price',
  'discounted_price',
  'special_price',
  'final_price',
  'price',
  'unit_price',
  'amount',
];
const MRP_KEYS = ['mrp', 'mrp_price', 'max_retail_price', 'original_price', 'list_price'];

const findAmount = (medicine, keys) => {
  if (!medicine || typeof medicine !== 'object') return null;
  const sources = [
    medicine,
    ...NESTED_PRICE_KEYS.map((key) => medicine[key]).filter((v) => v && typeof v === 'object'),
  ];
  for (const source of sources) {
    for (const key of keys) {
      const num = parseAmount(source[key]);
      if (num != null && num > 0) return num;
    }
  }
  return null;
};

/** Unit MRP of a prescribed medicine (flat or nested product / variant keys). */
export const getMedicineMrp = (medicine) => findAmount(medicine, MRP_KEYS);

/** Unit selling price; falls back to MRP when no selling price is sent. */
export const getMedicineUnitPrice = (medicine) => findAmount(medicine, SELLING_KEYS) ?? getMedicineMrp(medicine);

const GST_CLASS_KEYS = ['gst_tax_class', 'unicommerce_gst_class', 'gst_class', 'gst'];
const GST_NESTED_KEYS = ['variant', 'product_variant', 'product', 'medicine'];

const readGstPercent = (source) => {
  if (source == null || source === '') return 0;
  if (typeof source === 'number') return source > 0 && source <= 100 ? source : 0;
  if (typeof source === 'string') {
    const match = source.match(/(\d+(?:\.\d+)?)/);
    const n = match ? Number(match[1]) : 0;
    return n > 0 && n <= 100 ? n : 0;
  }
  if (typeof source !== 'object') return 0;
  const direct = Number(
    source.percent ?? source.tax_percentage ?? source.gst_percent ?? source.gst_percentage ?? source.percentage,
  );
  if (Number.isFinite(direct) && direct > 0 && direct <= 100) return direct;
  return readGstPercent(source.code || source.name);
};

/** GST % from the product subcategory tax class on a prescription item. */
export const getMedicineGstPercent = (medicine) => {
  if (!medicine || typeof medicine !== 'object') return 0;
  const sources = [
    medicine,
    ...GST_NESTED_KEYS.map((key) => medicine[key]).filter((value) => value && typeof value === 'object'),
  ];
  for (const source of sources) {
    for (const key of GST_CLASS_KEYS) {
      const percent = readGstPercent(source[key]);
      if (percent > 0) return percent;
    }
    const direct = readGstPercent(source.gst_percent ?? source.tax_percent ?? source.gst_percentage);
    if (direct > 0) return direct;
  }
  return 0;
};

/** API discount % when present; otherwise the MRP vs selling gap. */
export const getMedicineDiscountPercent = (medicine, mrp, selling) => {
  const api = Number(medicine?.discount ?? medicine?.discount_percent);
  if (Number.isFinite(api) && api > 0) return api;
  if (mrp != null && selling != null && mrp > selling && mrp > 0) {
    return Math.round(((mrp - selling) / mrp) * 10000) / 100;
  }
  return 0;
};

export const formatDiscountOff = (value) => {
  const pct = Number(value);
  if (!Number.isFinite(pct) || pct <= 0) return '';
  const rounded = Math.round(pct * 100) / 100;
  return `${rounded}% off`;
};

/** "10 tablets" / "2" / 2 becomes 2; missing becomes 1. */
export const getMedicineQuantity = (medicine) => {
  const label = resolveMedicineQuantityLabel(medicine);
  const raw =
    label ||
    medicine?.quantity ||
    medicine?.qty ||
    medicine?.prescribed_quantity ||
    medicine?.doctor_quantity ||
    medicine?.prescription_quantity;
  if (raw != null && typeof raw === 'object') {
    const nested = raw.value ?? raw.qty ?? raw.quantity;
    const match = String(nested ?? '').match(/\d+(\.\d+)?/);
    const num = match ? Number(match[0]) : NaN;
    return Number.isFinite(num) && num > 0 ? num : 1;
  }
  const match = String(raw ?? '').match(/\d+(\.\d+)?/);
  const num = match ? Number(match[0]) : NaN;
  return Number.isFinite(num) && num > 0 ? num : 1;
};

/** Prefer selling / unit / mrp style fields from a medicine item. */
export const getMedicinePrice = (medicine) => getMedicineUnitPrice(medicine);

const medicineKey = (medicine) =>
  String(
    medicine?.id ??
      medicine?.medicine_id ??
      medicine?.product_id ??
      medicine?.variant_id ??
      medicine?.medicine_name ??
      medicine?.name ??
      '',
  )
    .trim()
    .toLowerCase();

const withoutEmpty = (obj) =>
  Object.fromEntries(
    Object.entries(obj ?? {}).filter(([, v]) => v != null && !(typeof v === 'string' && v.trim() === '')),
  );

/** Download items win, but missing fields (price, mrp, ...) are filled from the screen items. */
export const mergeMedicineItems = (primary, fallback) => {
  if (!primary.length) return fallback;
  if (!fallback.length) return primary;
  const byKey = new Map(fallback.map((item) => [medicineKey(item), item]));
  return primary.map((item, index) => {
    const match = byKey.get(medicineKey(item)) ?? fallback[index] ?? {};
    return { ...match, ...withoutEmpty(item) };
  });
};

export const getRecommendedDietPlans = (payload) => {
  if (!payload || typeof payload !== 'object') return [];
  const lists = [
    payload.diets,
    payload.appointment?.diets,
    payload.prescription?.diets,
    payload.recommended_diets,
  ];
  for (const list of lists) {
    if (Array.isArray(list) && list.length) return list.filter(Boolean);
  }
  return [];
};

const toCarePlanList = (value) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return [value];
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
};

const normalizeCarePlan = (entry) => {
  if (typeof entry === 'string' || typeof entry === 'number') {
    const id = String(entry).trim();
    return id ? { id, package_id: id } : null;
  }
  if (!entry || typeof entry !== 'object') return null;
  const nested = entry.package && typeof entry.package === 'object' ? entry.package : null;
  const merged = nested ? { ...nested, ...entry } : { ...entry };
  const id = String(
    entry.package_id || nested?.id || entry.id || (typeof entry.package === 'string' ? entry.package : '') || '',
  ).trim();
  if (!id && !merged.name && !merged.title) return null;
  return { ...merged, id: id || merged.id || null, package_id: id || null };
};

/**
 * Care plans / packages recommended by the doctor on the prescription
 * (backend key `prescribe_package`: array of package objects; tolerates a single object or id).
 */
export const getRecommendedCarePlans = (payload) => {
  if (!payload || typeof payload !== 'object') return [];
  const lists = [
    payload.prescription?.prescribe_package,
    payload.prescribe_package,
    payload.appointment?.prescription?.prescribe_package,
    payload.appointment?.prescribe_package,
    payload.data?.prescription?.prescribe_package,
    payload.data?.prescribe_package,
    payload.prescription?.prescribed_packages,
    payload.prescribed_packages,
  ];
  for (const list of lists) {
    const rows = toCarePlanList(list).map(normalizeCarePlan).filter(Boolean);
    if (rows.length) return rows;
  }
  return [];
};

const carePlanPriceLabel = (plan) => {
  const price = Number(plan?.selling_price ?? plan?.price);
  return Number.isFinite(price) && price > 0 ? 'Rs ' + price.toFixed(2) : '';
};

export const getPaymentAmount = (payload) => {
  const payment =
    payload?.payment || payload?.appointment?.payment || payload?.consultation?.payment || null;
  if (!payment) return null;
  return payment.consultation_fee ?? payment.amount ?? payment.total_amount ?? payment.paid_amount ?? null;
};

export const getConcernText = (payload) => {
  const normalized = normalizePrescriptionPayload(payload);
  return String(
    normalized.appointment?.concern ||
      payload?.concern ||
      normalized.prescription?.symptom_description ||
      normalized.prescription?.diagnosis ||
      normalized.prescription?.chief_complaint ||
      '',
  ).trim();
};

export const getDiagnosisText = (prescription) => {
  if (!prescription) return '';
  return String(
    prescription.diagnosis_advice ||
      prescription.diagnosis ||
      prescription.provisional_diagnosis ||
      prescription.clinical_diagnosis ||
      prescription.condition ||
      '',
  ).trim();
};

export const getDietAdvice = (prescription) => {
  if (!prescription) return [];
  return asAdviceList(
    prescription.diet ||
      prescription.diet_advice ||
      prescription.dietary_advice ||
      prescription.diet_recommendations ||
      prescription.suggested_diet ||
      prescription.diet_plan ||
      prescription.lifestyle?.diet ||
      prescription.lifestyle?.diet_advice,
  );
};

export const getDoList = (prescription) => {
  if (!prescription) return [];
  return asAdviceList(
    prescription.dos ||
      prescription.do_list ||
      prescription["do's"] ||
      prescription.do_and_dont?.dos ||
      prescription.do_and_dont?.["do's"] ||
      prescription.dos_and_donts?.dos ||
      prescription.lifestyle?.["do's"] ||
      prescription.lifestyle?.dos,
  );
};

export const getDontList = (prescription) => {
  if (!prescription) return [];
  return asAdviceList(
    prescription.donts ||
      prescription.dont_list ||
      prescription["don'ts"] ||
      prescription.do_and_dont?.donts ||
      prescription.do_and_dont?.["don'ts"] ||
      prescription.dos_and_donts?.donts ||
      prescription.lifestyle?.["don'ts"] ||
      prescription.lifestyle?.donts,
  );
};

export const getSuggestionList = (prescription) => {
  if (!prescription) return [];
  return asAdviceList(
    prescription.suggestions ||
      prescription.suggestion ||
      prescription.general_instructions ||
      prescription.patient_instructions ||
      prescription.instructions,
  );
};

export const getClinicalAdvisory = (prescription) => {
  if (!prescription) return '';
  return String(
    prescription.clinical_notes ||
      prescription.clinical_advisory ||
      prescription.warning ||
      prescription.important_notes ||
      '',
  ).trim();
};

export const getClinicalText = (value) => {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  return asAdviceList(value).join(', ').trim();
};

export const getAllergiesList = (prescription) => {
  if (!prescription) return [];
  return asAdviceList(
    prescription.allergies ||
      prescription.allergy ||
      prescription.known_allergies ||
      prescription.allergy_history,
  );
};

export const getPastIllnessText = (prescription) =>
  getClinicalText(
    prescription?.history_of_past_illness ||
      prescription?.history_of_past_illnesses ||
      prescription?.past_illness ||
      prescription?.past_illness_history ||
      prescription?.past_medical_history ||
      prescription?.medical_history ||
      prescription?.hopi ||
      prescription?.clinical_findings?.history_of_past_illness ||
      prescription?.clinical_findings?.past_illness,
  );

export const getFamilyHistoryText = (prescription) =>
  getClinicalText(
    prescription?.family_history ||
      prescription?.family_medical_history ||
      prescription?.hereditary_history,
  );

const humanizeKey = (key) =>
  key
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());

const isEmptyValue = (value) =>
  value == null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0);

/** String / array / `{ key: value }` history payload becomes readable lines ("Diet: Veg"). */
export const getHistoryLines = (value) => {
  if (isEmptyValue(value)) return [];
  if (typeof value === 'string' || typeof value === 'number') return [String(value).trim()].filter(Boolean);
  if (typeof value === 'boolean') return [value ? 'Yes' : 'No'];
  if (Array.isArray(value)) return value.flatMap((item) => getHistoryLines(item));
  if (typeof value === 'object') {
    return Object.entries(value).flatMap(([key, inner]) => {
      if (isEmptyValue(inner)) return [];
      const text = getHistoryLines(inner).join(', ');
      return text ? [`${humanizeKey(key)}: ${text}`] : [];
    });
  }
  return [];
};

export const getPersonalHistoryLines = (prescription) => getHistoryLines(prescription?.personal_history);

export const getGynaecologicalLines = (prescription) =>
  getHistoryLines(
    prescription?.gynaecological ??
      prescription?.gynaecological_history ??
      prescription?.gynecological ??
      prescription?.gynecological_history,
  );

export const getSymptomDescription = (prescription) =>
  getClinicalText(
    prescription?.symptom_description ||
      prescription?.symptoms ||
      prescription?.chief_complaint ||
      prescription?.presenting_complaint ||
      prescription?.clinical_findings?.chief_complaint ||
      prescription?.clinical_findings?.symptom_description,
  );

export const getFollowUpInfo = (prescription, appointment) => {
  const followUp =
    (prescription?.follow_up && typeof prescription.follow_up === 'object'
      ? prescription.follow_up
      : null) ||
    (appointment?.follow_up && typeof appointment.follow_up === 'object'
      ? appointment.follow_up
      : null) ||
    null;
  const dateRaw = followUp?.date || followUp?.follow_up_date || appointment?.follow_up_date || null;
  const date = dateRaw ? String(dateRaw).trim() : null;
  const reason = getClinicalText(
    followUp?.reason || followUp?.note || followUp?.notes || followUp?.purpose,
  );
  const notes = getClinicalText(followUp?.instructions || followUp?.advice || followUp?.description);
  const status = getClinicalText(followUp?.status || followUp?.appointment_status);
  return {
    date,
    dateLabel: date ? formatIssuedLabel(date) : null,
    reason: reason || null,
    schedule: Boolean(followUp?.schedule ?? followUp?.scheduled ?? (date || reason || notes)),
    notes: notes || null,
    status: status || null,
    hasContent: Boolean(date || reason || notes || status || followUp?.schedule),
  };
};

export const consultationHasPrescription = (payload) => {
  const normalized = normalizePrescriptionPayload(payload);
  if (hasPrescribedData({ prescription: normalized.prescription })) return true;
  if (getRecommendedDietPlans(payload).length > 0) return true;
  if (getRecommendedCarePlans(payload).length > 0) return true;
  return (
    getDietAdvice(normalized.prescription).length > 0 ||
    getDoList(normalized.prescription).length > 0 ||
    getDontList(normalized.prescription).length > 0 ||
    getSuggestionList(normalized.prescription).length > 0
  );
};

const lineList = (title, items) => {
  if (!items.length) return [];
  return [title, ...items.map((item) => `  • ${item}`), ''];
};

const medicineLine = (medicine, index) => {
  const name = String(
    medicine?.name ||
      medicine?.medicine_name ||
      medicine?.product_name ||
      medicine?.title ||
      `Medicine ${index + 1}`,
  ).trim();
  const chips = getMedicineScheduleChips(medicine)
    .map((c) => `${c.caption}: ${c.label}`)
    .join(' | ');
  const notes = String(medicine?.instructions || medicine?.notes || medicine?.advice || '').trim();
  const unit = getMedicineUnitPrice(medicine);
  const mrp = getMedicineMrp(medicine);
  const qty = getMedicineQuantity(medicine);
  const unitLabel = unit != null ? plainMoney(unit) : '';
  const lineTotal = unit != null ? plainMoney(unit * qty) : '';
  const mrpLabel = mrp != null && mrp > unit ? plainMoney(mrp) : '';
  const priceLine =
    unitLabel && lineTotal
      ? `     Price: Rs ${unitLabel} x ${qty} = Rs ${lineTotal}${
          mrpLabel ? ` (MRP Rs ${mrpLabel})` : ''
        }`
      : '';
  return [
    `  ${index + 1}. ${name}`,
    chips ? `     ${chips}` : '',
    priceLine,
    notes ? `     Notes: ${notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
};

export const buildPrescriptionDownloadText = (data) => {
  const root = data?.data && typeof data.data === 'object' ? data.data : data;
  if (!root || typeof root !== 'object') {
    throw new Error('Prescription data is empty');
  }
  const doctor = root.doctor || {};
  const patient = root.patient || {};
  const appointment = root.appointment || {};
  const prescription = root.prescription || root;
  const doctorName = String(doctor.name || doctor.doctor_name || doctor.full_name || '').trim();
  const specialization = Array.isArray(doctor.doctor_specialization)
    ? doctor.doctor_specialization.join(', ')
    : String(doctor.doctor_specialization || doctor.specialization || doctor.speciality || '').trim();
  const patientName = String(patient.name || patient.patient_name || patient.full_name || '').trim();
  const code = String(prescription.prescription_code || root.prescription_code || root.id || '').trim();
  const issuedOn = formatIssuedLabel(
    appointment.appointment_date || root.issued_on || prescription.created_at || appointment.date || null,
  );
  const medicines = getMedicineItems(prescription);
  const dos = getDoList(prescription);
  const donts = getDontList(prescription);
  const diets = getDietAdvice(prescription);
  const dietPlans = getRecommendedDietPlans(root);
  const suggestions = getSuggestionList(prescription);
  const allergies = getAllergiesList(prescription);
  const followUp = getFollowUpInfo(prescription, appointment);
  const symptoms = getSymptomDescription(prescription);
  const pastIllness = getPastIllnessText(prescription);
  const familyHistory = getFamilyHistoryText(prescription);
  const personalHistory = getPersonalHistoryLines(prescription);
  const gynaecological = getGynaecologicalLines(prescription);
  const advisory = getClinicalAdvisory(prescription);
  const diagnosis = getDiagnosisText(prescription);

  const sections = [
    'AYURMUNI',
    'Digital Prescription',
    '----------------------------------------',
    `Prescription: ${code || '-'}`,
    `Issued on: ${issuedOn}`,
    `Doctor: ${doctorName || '-'}`,
    `Specialization: ${specialization || '-'}`,
    `Patient: ${patientName || '-'}`,
    '----------------------------------------',
    '',
  ];
  const clinical = [
    symptoms ? `  Chief Complaint: ${symptoms}` : '',
    ...allergies.map((item) => `  Allergies: ${item}`),
    pastIllness ? `  Past Illness: ${pastIllness}` : '',
    familyHistory ? `  Family History: ${familyHistory}` : '',
    ...personalHistory.map((item) => `  Personal History: ${item}`),
    ...gynaecological.map((item) => `  Gynaecological History: ${item}`),
    advisory ? `  ${advisory}` : '',
  ].filter(Boolean);
  if (clinical.length) sections.push('Clinical Findings', ...clinical, '');
  if (diagnosis) sections.push('Diagnosis & Advice', `  ${diagnosis}`, '');
  if (medicines.length) {
    sections.push('Prescribed Medicines');
    medicines.forEach((med, i) => sections.push(medicineLine(med, i)));
    const total = medicines.reduce((sum, med) => {
      const unit = getMedicineUnitPrice(med);
      return unit != null ? sum + unit * getMedicineQuantity(med) : sum;
    }, 0);
    const totalLabel = plainMoney(total);
    if (totalLabel) sections.push(`  Total amount: Rs ${totalLabel}`);
    sections.push('');
  }
  const dietLines = [
    ...dietPlans.map((d) => String(d?.name || d?.title || d?.diet_name || d).trim()).filter(Boolean),
    ...diets,
  ];
  sections.push(...lineList('Recommended Diet', dietLines));
  sections.push(
    ...lineList(
      'Recommended Care Plans',
      getRecommendedCarePlans(root).map((plan) =>
        [String(plan?.name || plan?.title || 'Care Plan').trim(), carePlanPriceLabel(plan)]
          .filter(Boolean)
          .join(' - '),
      ),
    ),
  );
  const lifestyle = [...dos.map((item) => `Do's: ${item}`), ...donts.map((item) => `Don'ts: ${item}`)];
  sections.push(...lineList('Lifestyle Guidelines', lifestyle));
  sections.push(...lineList('Additional Instructions', suggestions));
  if (followUp.hasContent) {
    sections.push('Follow-up');
    if (followUp.dateLabel) sections.push(`  Date: ${followUp.dateLabel}`);
    if (followUp.reason) sections.push(`  Reason: ${followUp.reason}`);
    if (followUp.notes) sections.push(`  Notes: ${followUp.notes}`);
    sections.push('');
  }
  sections.push('----------------------------------------', 'This is a computer generated prescription.');
  return sections.join('\n');
};

export const saveBrowserFile = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};
