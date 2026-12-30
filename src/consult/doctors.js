import { cleanDoctorPhoto } from '../utils/doctorPhoto';
import { calculateFeeBreakdown, parseFeeQuoteConfig } from '../cart/feeQuote';
import {
  consultationFeeAmount,
  doctorDisplayName,
  doctorFeeLabel,
  formatRupee,
  resolveImageUrl,
} from '../home/catalog';

export const CONSULT_BOOKING_KEY = 'ayurmuni_consult_booking';
export const CONSULT_PAY_KEY = 'ayurmuni_consult_pay';
export const CONSULT_PENDING_PAYMENT_KEY = 'ayurmuni_consult_pending';

export const getDoctorId = (item) =>
  String(item?.doctor_id ?? item?.id ?? item?.doctorId ?? item?.user_id ?? '').trim();

export const doctorFavorite = (item) => {
  const raw = item?.is_favorite ?? item?.is_favourite ?? item?.isFavorite ?? item?.favorite;
  return raw === true || raw === 'true' || raw === 1 || raw === '1';
};

export const favoriteFromToggle = (response) => {
  const raw =
    response?.is_favorite ??
    response?.is_favourite ??
    response?.data?.is_favorite ??
    response?.data?.is_favourite ??
    response?.data?.favorite;
  if (raw === undefined || raw === null) return undefined;
  return raw === true || raw === 'true' || raw === 1 || raw === '1';
};

const toFeeNumber = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const readGlobalConsultationFee = (source) => {
  if (!source || typeof source !== 'object') return null;
  const candidates = [
    source?.configurations?.consultation?.global_fee,
    source?.configurations?.consultation?.fee?.global_fee,
    source?.configuration?.consultation?.global_fee,
    source?.configuration?.consultation?.fee?.global_fee,
    source?.doctor?.configurations?.consultation?.global_fee,
    source?.doctor?.configurations?.consultation?.fee?.global_fee,
  ];
  for (const raw of candidates) {
    const fee = toFeeNumber(raw);
    if (fee != null && fee > 0) return fee;
  }
  return null;
};

export const applyDoctorFeesToResponse = (response) => {
  if (!response || typeof response !== 'object') return response;
  const data = response.data;
  if (data == null) return response;
  const wrapperGlobal = readGlobalConsultationFee(data) ?? readGlobalConsultationFee(response);
  const stamp = (item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const globalFee = readGlobalConsultationFee(item) ?? wrapperGlobal;
    if (globalFee == null || globalFee <= 0) return item;
    return { ...item, consultation_fee: globalFee };
  };
  if (Array.isArray(data)) return { ...response, data: data.map(stamp) };
  if (Array.isArray(data.results)) {
    return { ...response, data: { ...data, results: data.results.map(stamp) } };
  }
  return { ...response, data: stamp(data) };
};

export const parseDoctor = (response) => {
  if (!response || response.success === false) return null;
  const data = response.data ?? response;
  if (Array.isArray(data?.results) && data.results[0]) return data.results[0];
  if (Array.isArray(data) && data[0]) return data[0];
  if (data && typeof data === 'object' && (getDoctorId(data) || data.full_name || data.slots)) {
    return data;
  }
  return null;
};

/** Book-slot may omit data.amount. Same order as the app's RazorpayScreen. */
export const consultPayableRupees = (data, fallback = 0) => {
  const summary = data?.summary ?? {};
  const direct = [
    data?.amount,
    data?.total_payable_amount,
    summary?.total_payable_amount,
    summary?.payable_amount,
    summary?.amount,
  ];
  for (const value of direct) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }

  const parsed = parseFeeQuoteConfig(data, fallback);
  if (parsed) {
    const breakdown = calculateFeeBreakdown({
      baseAmount: parsed.baseAmount,
      discount: parsed.couponDiscount ?? 0,
      gst: parsed.gst,
      platformFee: parsed.platformFee,
      includeShipping: false,
      includeCod: false,
    });
    if (breakdown.total > 0) return breakdown.total;
  }

  return fallback > 0 ? fallback : 0;
};

export const toRazorpayPaise = (apiAmount, fallbackRupees) => {
  const fallback = Math.round(Number(fallbackRupees) || 0);
  const fallbackPaise = fallback * 100;
  const n = Number(apiAmount);
  if (!Number.isFinite(n) || n <= 0) return fallbackPaise > 0 ? fallbackPaise : 0;
  if (fallback > 0 && Math.round(n) === fallbackPaise) return Math.round(n);
  if (n < 100000) return Math.round(n * 100);
  return Math.round(n);
};

const DOCTOR_IMAGE_KEYS = [
  'cover_image', 'image_url', 'thumbnail_url', 'profile_image', 'doctor_image',
  'profile_picture', 'avatar', 'photo', 'doctor_profile_image', 'image',
  'icon_url', 'media_url', 'banner_image',
];

export const doctorImage = (item) => {
  if (!item || typeof item !== 'object') return '';
  const source = {
    ...item,
    profile_image:
      [item.profile_image, item.doctor_image, item.profile_picture, item.avatar, item.photo, item.doctor_profile_image]
        .find((value) => cleanDoctorPhoto(value)) || '',
  };
  for (const key of DOCTOR_IMAGE_KEYS) {
    if (source[key] && !cleanDoctorPhoto(source[key])) source[key] = '';
  }
  const resolved = resolveImageUrl(source);
  const url = cleanDoctorPhoto(resolved) ? resolved : '';
  if (url) return url;
  const nested = item.doctor && item.doctor !== item ? item.doctor : null;
  return nested ? doctorImage(nested) : '';
};

const truthyFlag = (value) =>
  value === true || value === 'true' || value === 1 || value === '1';

/** True when list/detail payload says the doctor has bookable slots. */
export const doctorHasOpenSlots = (item) => {
  if (!item || typeof item !== 'object') return false;
  if (truthyFlag(item.has_availability) || truthyFlag(item.is_available)) return true;
  if (Number(item.available_slots_count) > 0) return true;
  if (String(item.earliest_available_date || '').trim()) return true;
  const status = String(item.availability_status || item.availability || '')
    .trim()
    .toLowerCase();
  return status === 'available' || status === 'online';
};

const AVAILABILITY_KEYS = [
  'has_availability',
  'is_available',
  'available_slots_count',
  'earliest_available_date',
  'availability_status',
  'availability',
];

const hasAvailabilityValue = (obj) =>
  AVAILABILITY_KEYS.some((key) => {
    const v = obj?.[key];
    if (v === undefined || v === null) return false;
    if (typeof v === 'string' && v.trim() === '') return false;
    return true;
  });

/**
 * True only when the payload actually carries availability data.
 * A missing field means "unknown", which must not be treated as unavailable.
 */
export const doctorAvailabilityKnown = (item) => {
  if (!item || typeof item !== 'object') return false;
  if (hasAvailabilityValue(item)) return true;
  const nested = item.doctor && item.doctor !== item ? item.doctor : null;
  return nested ? hasAvailabilityValue(nested) : false;
};

/** Known to have no bookable slot (today or later). Unknown availability is not unavailable. */
export const doctorKnownUnavailable = (item) => {
  if (!doctorAvailabilityKnown(item)) return false;
  if (doctorHasOpenSlots(item)) return false;
  const nested = item.doctor && item.doctor !== item ? item.doctor : null;
  if (nested && doctorHasOpenSlots(nested)) return false;
  return true;
};

/** Patient-facing availability only: never show admin approval strings (port of app getDoctorAvailabilityLabel). */
const APPROVAL_STATUS_RE = /not\s*approved|unapproved|pending\s*approval|rejected|inactive|disabled/i;
export const getDoctorAvailabilityLabel = (item, available) => {
  const isAvailable = available ?? doctorHasOpenSlots(item);
  if (isAvailable) return 'Available';
  const raw = String(item?.availability_status || item?.availability || '').trim();
  if (!raw || APPROVAL_STATUS_RE.test(raw)) return 'Unavailable';
  const lower = raw.toLowerCase();
  if (lower === 'available' || lower === 'online') return 'Available';
  if (lower.includes('limited') || lower.includes('few')) return 'Limited slots';
  return 'Unavailable';
};

/** Port of app formatDoctorSpecialization: every specialization source flattened, de-duplicated. */
export const flattenDoctorSpecializations = (doctor) => {
  if (!doctor || typeof doctor !== 'object') return [];
  const out = [];
  const seen = new Set();
  const push = (value) => {
    if (value == null) return;
    if (typeof value === 'string') {
      value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((label) => {
          const key = label.toLowerCase();
          if (seen.has(key)) return;
          seen.add(key);
          out.push(label);
        });
      return;
    }
    if (typeof value === 'object') {
      const label = String(value.name ?? value.title ?? value.label ?? value.specialization ?? '').trim();
      if (label) push(label);
    }
  };
  [
    doctor.doctor_specialization,
    doctor.specializations,
    doctor.specialization,
    doctor.custom_specializations,
    doctor.other_specializations,
    doctor.health_diseases,
  ].forEach((source) => {
    if (Array.isArray(source)) source.forEach(push);
    else push(source);
  });
  return out;
};

export const formatDoctorSpecialization = (doctor) => flattenDoctorSpecializations(doctor).join(', ');

export const doctorSpeciality = (item) => {
  const merged = formatDoctorSpecialization(item);
  if (merged) return merged;
  const raw =
    item?.specialization_name ||
    item?.specialization ||
    item?.designation ||
    item?.qualification ||
    '';
  if (Array.isArray(raw)) {
    return raw.map((v) => v?.name || v).filter(Boolean).join(', ');
  }
  if (raw && typeof raw === 'object') return String(raw.name || raw.title || '');
  return String(raw).trim();
};

const isTrueFlag = (v) => v === true || v === 'true' || v === 1 || v === '1';

/** `is_dietitian` from doctor list / profile / slot / appointment payloads (top level or nested doctor). */
export const isDietitian = (item) => {
  if (!item || typeof item !== 'object') return false;
  return (
    isTrueFlag(item.is_dietitian) ||
    isTrueFlag(item.doctor?.is_dietitian) ||
    isTrueFlag(item.doctor_details?.is_dietitian) ||
    isTrueFlag(item.doctor_info?.is_dietitian) ||
    isTrueFlag(item.info?.is_dietitian) ||
    // Normalised appointment list rows keep the API row under `raw` / `rawData`.
    (item.raw && item.raw !== item ? isDietitian(item.raw) : false) ||
    (item.rawData && item.rawData !== item ? isDietitian(item.rawData) : false)
  );
};

/** "Dietitian" / "Doctor" - for labels like "About the doctor". */
export const getDoctorRoleLabel = (item) => (isDietitian(item) ? 'Dietitian' : 'Doctor');

const firstDoctorText = (...values) => {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return '';
};

const doctorYearValue = (value) => {
  const match = String(value ?? '').match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const years = Number(match[1]);
  return Number.isFinite(years) && years > 0 ? years : null;
};

/** Years of practice from experience_years, then years_of_practice / ayurveda_practice_years. */
export const doctorExperienceYears = (item) =>
  doctorYearValue(item?.experience_years) ??
  doctorYearValue(item?.years_of_practice) ??
  doctorYearValue(item?.ayurveda_practice_years) ??
  doctorYearValue(item?.experience_display) ??
  doctorYearValue(item?.experience);

export const doctorExperience = (item) => {
  const years = doctorExperienceYears(item);
  if (years != null) return `${Math.floor(years)}+ yrs exp`;
  const raw = item?.experience_display || item?.experience_years || item?.experience || '';
  return String(raw || '').trim();
};

/** Published global fee when set, otherwise the doctor's own consultation fee. Never a slot amount. */
export const listedConsultationFee = (doctor) => consultationFeeAmount(doctor);

export const doctorConsultFee = (item) => consultationFeeAmount(item);

export const doctorQualification = (item) =>
  firstDoctorText(item?.qualification, item?.designation, item?.degree);

export const doctorRegistrationNumber = (item) =>
  firstDoctorText(item?.registration_number, item?.registrationNumber, item?.ayurvedic_council_id);

export const doctorRegistrationCouncil = (item) =>
  firstDoctorText(item?.registration_council, item?.registrationCouncil, item?.council);

export const doctorCollege = (item) =>
  firstDoctorText(
    item?.college,
    item?.college_name,
    item?.institution_name,
    item?.institution,
    item?.university,
  );

/** Always show India — city/state are not displayed for doctors. */
export const doctorLocation = () => 'India';

export const toLabelList = (value) => {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item?.name) return String(item.name).trim();
        if (item?.title) return String(item.title).trim();
        if (item?.label) return String(item.label).trim();
        return '';
      })
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [];
};

export const resolveDoctorSpecializations = (doctor) => {
  const candidates = [
    doctor?.doctor_specialization,
    doctor?.specializations,
    doctor?.specialization,
    doctor?.specialization_name,
    doctor?.speciality,
    doctor?.specialty,
    doctor?.specialized_therapies,
  ];
  for (const candidate of candidates) {
    const list = toLabelList(candidate);
    if (list.length) return list;
  }
  return [];
};

/** Areas of practice from specializations, with specialised therapies as a fallback source. */
export const resolveDoctorPracticeAreas = (doctor) => {
  const seen = new Set();
  const out = [];
  const push = (value) => {
    toLabelList(value).forEach((label) => {
      const key = label.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(label);
    });
  };
  [
    doctor?.doctor_specialization,
    doctor?.specializations,
    doctor?.specialization,
    doctor?.specialized_therapies,
  ].forEach(push);
  return out;
};

export const resolveDoctorHealthDiseases = (doctor) => toLabelList(doctor?.health_diseases);

export const resolveConsultationModes = (doctor) => {
  const raw = doctor?.consultation_modes || doctor?.consultation_mode || doctor?.modes || [];
  if (Array.isArray(raw)) {
    return raw.map((mode) => String(mode?.name || mode).toLowerCase().trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((part) => part.toLowerCase().trim())
      .filter(Boolean);
  }
  return [];
};

export const doctorOffersVideo = (doctor) => {
  const modes = resolveConsultationModes(doctor);
  return !modes.length || modes.some((mode) => /video|online|virtual/.test(mode));
};

export const resolveLanguages = (doctor) =>
  toLabelList(
    doctor?.languages_spoken || doctor?.preferred_languages || doctor?.languages || doctor?.language,
  );

export const resolveSocialAccounts = (doctor) => {
  const social = doctor?.social_media || doctor?.social_links || doctor?.social || doctor?.socials || {};
  const pick = (...keys) => {
    for (const key of keys) {
      const value = doctor?.[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
  };
  return [
    {
      label: 'Facebook',
      url: pick('facebook', 'facebook_url') || String(social?.facebook || social?.fb || ''),
    },
    {
      label: 'Instagram',
      url: pick('instagram', 'instagram_url') || String(social?.instagram || social?.ig || ''),
    },
    {
      label: 'X',
      url: pick('twitter', 'twitter_url', 'x_url') || String(social?.twitter || social?.x || ''),
    },
    {
      label: 'LinkedIn',
      url: pick('linkedin', 'linkedin_url') || String(social?.linkedin || ''),
    },
  ].filter((item) => String(item.url || '').trim());
};

export const formatEarliestDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const doctorRating = (item) => {
  const n = Number(item?.average_rating ?? item?.rating ?? item?.ranking_score ?? 0);
  return Number.isFinite(n) && n > 0 ? n.toFixed(1) : '';
};

export const isSlotBookable = (slot, date) => {
  const dated = { ...(slot || {}), date: slot?.date || date };
  const status = String(dated?.status || '')
    .trim()
    .toLowerCase();
  if (status && status !== 'available') return false;
  const day = String(dated?.date || '').trim();
  const time = String(dated?.end_time || dated?.start_time || '').trim();
  if (day && time) {
    const parts = time.split(':');
    const iso = `${day}T${parts[0].padStart(2, '0')}:${(parts[1] || '00').padStart(2, '0')}:${(parts[2] || '00').slice(0, 2)}`;
    const end = new Date(iso);
    if (!Number.isNaN(end.getTime()) && end.getTime() <= Date.now()) return false;
  }
  return true;
};

export const withSlotDate = (slot, date) => {
  const slotDate = String(slot?.date || '').trim();
  const fallback = String(date || '').trim();
  if (slotDate || !fallback) return slot;
  return { ...slot, date: fallback };
};

export const pickFirstBookableSlot = (slots = [], date) => {
  for (const raw of slots) {
    const slot = withSlotDate(raw, date);
    if (isSlotBookable(slot, date)) return slot;
  }
  return null;
};

export const formatSlotTime = (time) => {
  if (!time) return '';
  const [h, m] = String(time).split(':');
  const hour = Number(h);
  if (!Number.isFinite(hour)) return String(time);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hr = hour % 12 || 12;
  return `${hr}:${String(m || '00').padStart(2, '0')} ${suffix}`;
};

export const groupSlotsByTime = (slots = [], date) => {
  const grouped = { Morning: [], Afternoon: [], Evening: [] };
  slots.forEach((item) => {
    const hour = Number(String(item?.start_time || '').split(':')[0]);
    const slot = {
      ...item,
      date: item.date || date,
      displayTime: formatSlotTime(item.start_time),
    };
    if (hour < 12) grouped.Morning.push(slot);
    else if (hour < 17) grouped.Afternoon.push(slot);
    else grouped.Evening.push(slot);
  });
  return Object.entries(grouped).filter(([, list]) => list.length);
};

export const futureDates = (days = 14) => {
  const list = [];
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  for (let i = 0; i < days; i += 1) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    list.push({
      fullDate: `${yyyy}-${mm}-${dd}`,
      label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      day: dd,
      isToday: i === 0,
    });
  }
  return list;
};

export const generateMonthDates = (monthOffset = 0) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
  const totalDays = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const dates = [];
  for (let i = 1; i <= totalDays; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), i);
    date.setHours(0, 0, 0, 0);
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    dates.push({
      fullDate: `${yyyy}-${mm}-${dd}`,
      label: date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
      day: dd,
      month: date.toLocaleDateString('en-US', { month: 'short' }),
      isToday: date.getTime() === today.getTime(),
      isDisabled: date < today,
    });
  }
  return dates;
};

export const listDoctors = (response) => {
  const data = response?.data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data)) return data;
  if (Array.isArray(response?.results)) return response.results;
  return [];
};

const BLOCKED_DOCTOR_STATUSES = new Set([
  'rejected',
  'pending',
  'draft',
  'inactive',
  'disabled',
  'blocked',
  'suspended',
]);

const APPROVED_DOCTOR_STATUSES = new Set(['approved', 'active', 'published', 'verified']);

export const isApprovedDoctor = (doctor) => {
  if (!doctor || typeof doctor !== 'object') return false;

  const status = String(
    doctor.approval_status ??
      doctor.profile_status ??
      doctor.doctor_status ??
      doctor.verification_status ??
      doctor.status ??
      '',
  )
    .trim()
    .toLowerCase();

  if (status) {
    if (BLOCKED_DOCTOR_STATUSES.has(status)) return false;
    if (APPROVED_DOCTOR_STATUSES.has(status)) return true;
  }

  const approved = doctor.is_approved ?? doctor.isApproved ?? doctor.approved;
  if (approved === false || approved === 'false' || approved === 0 || approved === '0') {
    return false;
  }
  if (approved === true || approved === 'true' || approved === 1 || approved === '1') {
    return true;
  }

  const active = doctor.is_active ?? doctor.isActive;
  if (active === false || active === 'false' || active === 0 || active === '0') {
    return false;
  }

  return true;
};

export const normalizeDoctorList = (response, { approvedOnly = false } = {}) => {
  let items = listDoctors(response).filter(
    (item) =>
      item &&
      getDoctorId(item) &&
      String(item.full_name || item.name || item.doctor_name || '').trim(),
  );
  if (approvedOnly) items = items.filter(isApprovedDoctor);
  return items;
};

export const hasMoreDoctorPages = (response, resultsLength, pageSize, pageLoaded) => {
  const data = response?.data ?? response;
  if (Array.isArray(data)) return resultsLength >= pageSize;
  if (data && typeof data === 'object') {
    if ('next' in data) return data.next != null && data.next !== '';
    if (data?.pagination?.next != null) return Boolean(data.pagination.next);
    if (data?.links?.next != null) return Boolean(data.links.next);
    const total =
      typeof data.count === 'number'
        ? data.count
        : typeof data.total === 'number'
          ? data.total
          : typeof data.total_count === 'number'
            ? data.total_count
            : null;
    const page =
      pageLoaded ??
      (typeof data.page === 'number'
        ? data.page
        : typeof data.current_page === 'number'
          ? data.current_page
          : null);
    if (total != null && page != null) return page * pageSize < total;
  }
  return resultsLength >= pageSize;
};

export { doctorDisplayName, doctorFeeLabel, formatRupee };
