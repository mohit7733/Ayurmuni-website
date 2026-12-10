const PREFIX_RE = /^[A-Z]{2,4}-/i;

export function formatDisplayId(prefix, rawId) {
  if (rawId == null) return '-';
  const raw = String(rawId).trim();
  if (!raw) return '-';
  if (PREFIX_RE.test(raw)) {
    const upper = raw.toUpperCase();
    const dash = upper.indexOf('-');
    return `${upper.slice(0, dash + 1)}${upper.slice(dash + 1)}`;
  }
  const alphanumeric = raw.replace(/[^a-zA-Z0-9]/g, '');
  const suffix = alphanumeric.slice(-5).toUpperCase();
  if (!suffix) return '-';
  return `${prefix}-${suffix}`;
}

export const formatPrescriptionId = (rawId) => formatDisplayId('PRX', rawId);
export const formatOrderId = (rawId) => formatDisplayId('ORD', rawId);
export const formatReceiptId = (rawId) => formatDisplayId('RCP', rawId);
export const formatConsultationId = (rawId) => formatDisplayId('CON', rawId);
export const formatAppointmentId = (rawId) => formatDisplayId('APT', rawId);

const isBookingCode = (value) => typeof value === 'string' && /^APT-/i.test(value.trim());

const cleanCode = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Appointment.booking_code (e.g. APT-1-20261210-000001) from the first source
 * that has one: source.booking_code, source.booking.booking_code or
 * source.appointment.booking_code. Returned exactly as the backend sent it.
 */
export const pickBookingCode = (...sources) => {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    const code =
      cleanCode(source.booking_code) ||
      cleanCode(source.booking?.booking_code) ||
      cleanCode(source.appointment?.booking_code);
    if (code) return code;
  }
  return '';
};

/**
 * Booking ID to display: the backend booking code as-is, otherwise the old
 * short APT- code built from fallbackId (an appointment UUID).
 */
export const formatBookingCode = (code, fallbackId) => {
  const clean = cleanCode(code);
  if (clean) return clean;
  if (fallbackId == null || String(fallbackId).trim() === '') return '';
  return formatAppointmentId(fallbackId);
};

/**
 * Booking ID to show the patient, ready to display (do not format it again).
 * 1. Appointment.booking_code, as-is (booking.booking_code in book-slot and
 *    verify-payment, or booking_code on appointment payloads).
 * 2. The old short code the backend sends as booking.id ("APT-" + last 5 hex
 *    chars of the appointment UUID) while no booking_code exists yet.
 * 3. An appointment UUID turned into the same short code by formatAppointmentId.
 * Slot ids and payment ids are never used: they belong to other records.
 */
export const resolveBookingDisplayId = (detail) => {
  if (!detail || typeof detail !== 'object') return '';
  const nested = detail.booking && typeof detail.booking === 'object' ? detail.booking : null;
  const code = pickBookingCode(nested, detail);
  if (code) return code;
  const legacyCode = [nested?.id, detail.id].find(isBookingCode);
  if (legacyCode) return legacyCode.trim();
  const fallback = [
    detail.appointment_id,
    nested?.appointment_id,
    detail.consultation_id,
    detail.booking_id,
  ].find((value) => value != null && String(value).trim() !== '');
  return fallback == null ? '' : formatBookingCode('', fallback);
};

export const formatDisplayIdHash = (prefix, rawId) => {
  const formatted = formatDisplayId(prefix, rawId);
  return formatted === '-' ? '-' : `#${formatted}`;
};
