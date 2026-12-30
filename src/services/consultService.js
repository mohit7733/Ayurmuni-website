import { apiClient } from './apiClient';
import {
  applyDoctorFeesToResponse,
  getDoctorId,
  hasMoreDoctorPages,
  listDoctors,
  normalizeDoctorList,
} from '../consult/doctors';
import { Utils } from '../common/utils';
import { BaseUrl } from '../config/key';
import { toApiPaymentGateway } from '../payment/gateways';

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && String(value).trim() !== '',
    ),
  );

const doctorsQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(cleanParams(params)).forEach(([key, value]) => {
    // App formatExperienceParam: experience is always sent as "N+".
    if (key === 'experience') {
      const v = String(value).trim();
      query.set(key, v.endsWith('+') ? v : `${v}+`);
      return;
    }
    query.set(key, String(value));
  });
  return query.toString();
};

export const getDoctors = async (params = {}) => {
  const qs = doctorsQuery(params);
  const response = await apiClient(qs ? `customers/doctors/?${qs}` : 'customers/doctors/', {
    method: 'GET',
  });
  return applyDoctorFeesToResponse(response);
};

/** Curated list for home / consult “Suggested doctors” rails only. */
export const getSuggestedDoctors = async () => {
  const response = await apiClient('customers/doctors/?suggested=true', { method: 'GET' });
  return applyDoctorFeesToResponse(response);
};

export const DOCTOR_LIST_PAGE_SIZE = 40;
const DOCTOR_LIST_MAX_PAGES = 100;

/** All approved doctors (paginates until the catalog is exhausted). */
export const getAllApprovedDoctors = async (params = {}) => {
  const merged = [];
  const seen = new Set();
  let page = 1;
  let hasMore = true;

  while (hasMore && page <= DOCTOR_LIST_MAX_PAGES) {
    const response = await getDoctors({
      ...params,
      page,
      page_size: DOCTOR_LIST_PAGE_SIZE,
    });
    if (response?.success === false) break;

    const batch = normalizeDoctorList(response, { approvedOnly: true });
    batch.forEach((doctor) => {
      const id = getDoctorId(doctor);
      if (!id || seen.has(id)) return;
      seen.add(id);
      merged.push(doctor);
    });

    const rawLength = listDoctors(response).length;
    hasMore = hasMoreDoctorPages(response, rawLength, DOCTOR_LIST_PAGE_SIZE, page);
    page += 1;
    if (!rawLength) hasMore = false;
  }

  return merged;
};

export const getTopDoctors = async () => getDoctors();

export const getDoctorById = async (id, extra = {}) =>
  getDoctors({ id, ...extra });

export const toggleFavDoctor = async (doctorId) =>
  apiClient(`favorites/doctors/?doctor_id=${encodeURIComponent(String(doctorId))}`, {
    method: 'POST',
  });

/** POST favorites/doctor-notify-me/?doctor_id= toggles a "Notify me" request for an unavailable doctor. */
export const toggleDoctorNotify = async (doctorId) =>
  apiClient(`favorites/doctor-notify-me/?doctor_id=${encodeURIComponent(String(doctorId))}`, {
    method: 'POST',
  });

export const getRecentVisitedDoctors = async () => {
  const response = await apiClient('customers/doctors/recent/', { method: 'GET' });
  return applyDoctorFeesToResponse(response);
};

const HISTORY_STATUSES = new Set([
  'pending',
  'confirmed',
  'cancelled',
  'completed',
  'reschedule',
  'rescheduled',
  'cancellation_requested',
  'missed',
]);

const HISTORY_TIMEFRAMES = new Set(['upcoming', 'today', 'past', 'all']);

/** History API accepts `status`, `timeframe`, and a date filter only when both ends are set. */
const historyQuery = (params = {}) => {
  const next = { ...params };
  const requested = String(next.status || next.appointment_status || '').trim().toLowerCase();
  delete next.appointment_status;
  if (HISTORY_TIMEFRAMES.has(requested)) {
    if (!next.timeframe && requested !== 'all') next.timeframe = requested;
    delete next.status;
  } else if (HISTORY_STATUSES.has(requested)) {
    next.status = requested;
  } else {
    delete next.status;
  }
  const timeframe = String(next.timeframe || '').trim().toLowerCase();
  if (!HISTORY_TIMEFRAMES.has(timeframe)) delete next.timeframe;
  else next.timeframe = timeframe;
  if (!next.from_date || !next.to_date) {
    delete next.from_date;
    delete next.to_date;
  }
  return next;
};

export const getConsultHistory = async (params = {}) => {
  const qs = doctorsQuery(historyQuery(params));
  return apiClient(
    qs
      ? `customers/doctors/consultation-history/?${qs}`
      : 'customers/doctors/consultation-history/',
    { method: 'GET' },
  );
};

// export const getDoctorSlip = async (doctorId) =>
//   apiClient(
//     `customers/doctor-slip/?doctor_id=${encodeURIComponent(String(doctorId))}`,
//     { method: 'GET' },
//   );

export const createConsultationPayment = async (data) => {
  const clean = cleanParams(data);
  // API accepts only cashfree | razorpay (never "payphi"); package_purchase_id books with a plan.
  if (clean.payment_gateway != null) clean.payment_gateway = toApiPaymentGateway(clean.payment_gateway);
  // Pay normally must not also carry a package, or the server books the visit with the plan.
  if (clean.skip_package_funding === true || String(clean.skip_package_funding).toLowerCase() === 'true') {
    clean.skip_package_funding = true;
    delete clean.package_purchase_id;
  }
  return apiClient('payments/customer/consultation/payment/book-slot/', {
    method: 'POST',
    body: JSON.stringify(clean),
  });
};

export const retryConsultationPayment = async (appointmentId, paymentGateway) => {
  const apiGateway = paymentGateway ? toApiPaymentGateway(paymentGateway) : undefined;
  let url = `payments/customer/consultation/payment/retry/?appointment_id=${encodeURIComponent(
    String(appointmentId),
  )}`;
  if (apiGateway) url += `&payment_gateway=${apiGateway}`;
  return apiClient(url, {
    method: 'POST',
    body: JSON.stringify(apiGateway ? { payment_gateway: apiGateway } : {}),
  });
};

export const getConsultationFeeQuote = async (slotId, couponCode, packagePurchaseId) => {
  const params = new URLSearchParams();
  params.set('slot_id', String(slotId));
  if (couponCode) params.set('coupon_code', String(couponCode));
  const purchaseId = String(packagePurchaseId || '').trim();
  if (purchaseId) params.set('package_purchase_id', purchaseId);
  else params.set('skip_package_funding', 'true');
  return apiClient(`payments/customer/consultation/fee-quote/?${params.toString()}`, {
    method: 'GET',
  });
};

/**
 * Cashfree: payment_id + gateway_order_id. The server loads the payment from Cashfree.
 * Razorpay also needs gateway_payment_id + gateway_signature.
 */
export const verifyConsultationPayment = async (data) => {
  const body = {
    payment_id: data?.payment_id,
    gateway_order_id: data?.gateway_order_id,
  };
  const paymentRef = String(data?.gateway_payment_id || '').trim();
  const signature = String(data?.gateway_signature || '').trim();
  if (paymentRef) body.gateway_payment_id = paymentRef;
  if (signature) body.gateway_signature = signature;
  const gateway = String(data?.payment_gateway ?? '').trim();
  if (gateway && gateway !== 'cashfree') body.payment_gateway = gateway;
  return apiClient('payments/customer/consultation/payment/verify-payment/', {
    method: 'POST',
    body: JSON.stringify(body),
  });
};

/** GET payments/customer/consultation/payment/<uuid>/ — includes gateway ids after the Cashfree webhook. */
export const getConsultationPayment = async (paymentId) =>
  apiClient(`payments/customer/consultation/payment/${encodeURIComponent(String(paymentId))}/`, {
    method: 'GET',
  });

export const getMedicalReceipt = async (consultationId) =>
  apiClient(
    `customers/doctors/consultation-receipt/?consultation_id=${encodeURIComponent(
      String(consultationId),
    )}`,
    { method: 'GET' },
  );

export const getDoctorSlip = async (doctorId) =>
  apiClient(
    `customers/doctor-slip/?doctor_id=${encodeURIComponent(String(doctorId))}`,
    { method: 'GET' },
  );

/** Query for the consultation record. appointment_id is always sent; the API rejects a lookup without it. */
export function buildConsultationLookupQuery(input) {
  const source = typeof input === 'object' && input ? input : { appointment_id: input };
  const appointmentId = String(source.appointment_id || source.appointmentId || '').trim();
  const consultationId = String(source.consultation_id || source.consultationId || '').trim();
  const params = new URLSearchParams();
  const appointment = appointmentId || consultationId;
  if (appointment) params.set('appointment_id', appointment);
  if (consultationId) params.set('consultation_id', consultationId);
  return params.toString();
}

export const getAppointmentDetail = async (lookupId, options = {}) => {
  const auth = options.auth !== false;
  const source =
    typeof lookupId === 'object' && lookupId
      ? lookupId
      : { appointment_id: lookupId, consultation_id: lookupId };
  const appointmentId = String(source.appointment_id || source.appointmentId || '').trim();
  const consultationId = String(source.consultation_id || source.consultationId || '').trim();
  const appointment = appointmentId || consultationId;
  if (!appointment) return { success: false, message: 'Appointment id missing' };

  const byAppointment = await apiClient(
    `customers/patient/consultation/?${buildConsultationLookupQuery({ appointment_id: appointment })}`,
    { method: 'GET' },
    auth,
  );
  if (byAppointment?.success) return byAppointment;
  if (!consultationId) return byAppointment;

  const byBoth = await apiClient(
    `customers/patient/consultation/?${buildConsultationLookupQuery({
      appointment_id: appointment,
      consultation_id: consultationId,
    })}`,
    { method: 'GET' },
    auth,
  );
  if (byBoth?.success) return byBoth;
  const retryMessage = String(byBoth?.message || '').toLowerCase();
  if (retryMessage.includes('appointment_id') && retryMessage.includes('required')) return byAppointment;
  return byBoth;
};

export const appointmentActionAPI = async (appointmentId, payload = {}) => {
  const body = { action: payload.action };

  if (payload.action === 'reschedule') {
    body.availability = String(payload.availability || '').trim();
    body.reschedule_reason = String(payload.reschedule_reason || '').trim();
  } else if (payload.action === 'confirm_reschedule') {
    body.availability = String(payload.availability || '').trim();
  } else if (payload.action === 'cancel') {
    body.cancellation_reason = String(payload.cancellation_reason || '').trim();
    const detail = String(payload.cancellation_reason_detail || '').trim();
    if (body.cancellation_reason === 'other_reasonable_circumstance' && detail) {
      body.cancellation_reason_detail = detail;
    }
  } else if (payload.action === 'mark_doctor_missed') {
    const missed = String(payload.missed_reason || '').trim();
    if (missed) body.missed_reason = missed;
  }

  return apiClient(`customers/doctors/appointments/action/?id=${encodeURIComponent(String(appointmentId))}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
};

const pdfUrlFromJson = (json) =>
  json?.data?.url ||
  json?.data?.file_url ||
  json?.data?.pdf_url ||
  json?.data?.prescription_url ||
  json?.data?.download_url ||
  json?.url ||
  json?.file_url ||
  json?.pdf_url ||
  json?.prescription_url ||
  json?.download_url ||
  '';

export const downloadPrescriptionFile = async (prescriptionID) => {
  const token = await Utils.getData('_TOKEN');
  if (!token) throw new Error('Not authenticated');
  const response = await fetch(
    `${BaseUrl.base_url}customers/prescription/download/?prescription_id=${encodeURIComponent(
      String(prescriptionID),
    )}`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/pdf, application/octet-stream, application/json, */*',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(`Prescription download failed: ${response.status}`);
  }
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/pdf')) {
    return { success: true, status: response.status, data: await response.arrayBuffer() };
  }
  if (contentType.includes('application/json')) {
    const json = await response.json();
    const pdfUrl = pdfUrlFromJson(json);
    if (pdfUrl) {
      const pdfResponse = await fetch(pdfUrl);
      if (!pdfResponse.ok) {
        throw new Error(`Prescription PDF fetch failed: ${pdfResponse.status}`);
      }
      return { success: true, status: pdfResponse.status, data: await pdfResponse.arrayBuffer() };
    }
    const base64 = json?.data?.base64 || json?.base64 || json?.data?.pdf_base64 || json?.pdf_base64;
    if (base64) {
      return { success: true, status: response.status, base64 };
    }
    const prescriptionData = json?.data && typeof json.data === 'object' ? json.data : null;
    if (
      prescriptionData &&
      (prescriptionData.prescription_code ||
        prescriptionData.medicines ||
        prescriptionData.id ||
        prescriptionData.doctor ||
        prescriptionData.patient)
    ) {
      return { success: true, status: response.status, prescriptionData };
    }
    throw new Error('Prescription PDF URL/data not found in API response');
  }
  return { success: true, status: response.status, data: await response.arrayBuffer() };
};
