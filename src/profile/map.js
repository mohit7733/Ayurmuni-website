import { formatRupee, mapCatalogProductItem, resolveImageUrl } from '../home/catalog';
import { getAppointmentIds } from '../consult/appointmentUtils';
import { pickBookingCode } from '../utils/formatDisplayId';
import { doctorDisplayName, doctorExperience, doctorImage, getDoctorId } from '../consult/doctors';
import { resolveOrderItems } from '../utils/orderDetailUtils';

export const mapOrderToListItem = (order) => {
  const items = resolveOrderItems(order);
  const first = items[0];
  const firstTitle =
    first?.variant?.variant_title || first?.product_name || first?.name || 'Order';
  const moreCount = Math.max(0, items.length - 1);
  return {
    id: String(order?.id ?? order?.order_code ?? ''),
    orderCode: String(order?.order_code || order?.order_number || order?.id || ''),
    title: moreCount > 0 ? `${firstTitle} +${moreCount} more` : firstTitle,
    status: String(order?.order_status || order?.status || 'pending'),
    date: order?.created_at
      ? new Date(order.created_at).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : '',
    amount: formatRupee(order?.total_amount ?? order?.payable_amount ?? 0),
    image: resolveImageUrl(first?.variant || first),
    items,
    raw: order,
  };
};

const formatOrderDate = (value) => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

/** Order line image: variant, line item, then nested product (incl. images[]), first usable URL. */
const firstImage = (list) => {
  if (!Array.isArray(list)) return '';
  for (const entry of list) {
    const url = typeof entry === 'string' ? entry : resolveImageUrl(entry) || entry?.url || entry?.src || '';
    if (typeof url === 'string' && url.trim()) return url.trim();
  }
  return '';
};
const recentItemImage = (item) => {
  const variant = item?.variant || null;
  const product = item?.product || variant?.product || null;
  for (const source of [variant, item, product]) {
    if (!source) continue;
    const url =
      resolveImageUrl(source) ||
      (typeof source.product_image === 'string' ? source.product_image.trim() : '') ||
      (typeof source.variant_image === 'string' ? source.variant_image.trim() : '') ||
      firstImage(source.images) ||
      firstImage(source.media) ||
      firstImage(source.variant_images);
    if (url) return url;
  }
  return '';
};

export const mapOrdersToRecentProducts = (orders = [], limit = 8) => {
  const sorted = [...orders].sort(
    (a, b) => new Date(b?.created_at ?? 0).getTime() - new Date(a?.created_at ?? 0).getTime(),
  );
  const recentItems = [];

  for (const order of sorted) {
    const orderDate = formatOrderDate(order?.created_at);
    const items = resolveOrderItems(order);
    for (const item of items) {
      if (recentItems.length >= limit) break;
      recentItems.push({
        id: String(item?.id ?? item?.variant?.variant_id ?? recentItems.length),
        variantId: String(
          item?.variant?.variant_id ??
            item?.variant_id ??
            item?.product_variant_id ??
            item?.variant?.id ??
            '',
        ),
        name: item?.variant?.variant_title || item?.product_name || item?.name || 'Product',
        price: Number(item?.selling_price ?? item?.variant?.selling_price ?? 0),
        image: recentItemImage(item),
        lastOrdered: orderDate,
      });
    }
    if (recentItems.length >= limit) break;
  }

  return recentItems;
};

/** Order line + catalog payload shaped like a Trending Now product card. */
export const catalogCardFromProduct = (product, variantId, fallback = {}) => {
  if (!product || typeof product !== 'object' || product.success === false) return null;
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const variant =
    variants.find(
      (entry) =>
        String(entry?.id) === String(variantId) ||
        String(entry?.variant_id) === String(variantId),
    ) || product;
  const mapped = mapCatalogProductItem({ ...product, ...variant, variant_id: variantId }) || {};
  return {
    ...mapped,
    variant_id: variantId,
    name: variant?.variant_title || variant?.name || mapped.name || fallback.name || 'Product',
    selling_price: variant?.selling_price ?? mapped.selling_price ?? fallback.price,
    mrp: variant?.mrp ?? mapped.mrp,
    image_url:
      imageFromProductPayload(product, variantId) || mapped.image_url || fallback.image || '',
    prescription_required: variant?.prescription_required ?? product?.prescription_required,
  };
};

/** Catalog product payload → image for a variant, when the order line has none. */
export const imageFromProductPayload = (product, variantId) => {
  if (!product || typeof product !== 'object') return '';
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const variant =
    variants.find(
      (entry) =>
        String(entry?.id) === String(variantId) ||
        String(entry?.variant_id) === String(variantId),
    ) || null;
  return (
    recentItemImage({ ...(variant || {}), variant, product }) ||
    resolveImageUrl(variant) ||
    resolveImageUrl(product)
  );
};

const pickFollowUpDate = (followUp, item) =>
  String(followUp?.date || followUp?.schedule || item?.follow_up_date || '').trim();

export const mapAppointment = (item) => {
  const doctor = item?.doctor || {};
  const appointment = item?.appointment || item;
  const ids = getAppointmentIds({ rawData: item, ...item, appointment });
  const id = ids.consultationId || ids.appointmentId;
  const doctorId = getDoctorId(doctor) || getDoctorId(item);
  const patient = appointment?.patient || item?.patient || null;
  const specialtyRaw =
    doctor?.doctor_specialization ||
    doctor?.specialization ||
    doctor?.specialization_name ||
    doctor?.qualification ||
    '';
  const specialty = Array.isArray(specialtyRaw)
    ? specialtyRaw.filter(Boolean).join(', ')
    : String(specialtyRaw || '').trim();
  const therapies = Array.isArray(doctor?.health_diseases)
    ? doctor.health_diseases.map((disease) => disease?.name || disease).filter(Boolean).join(', ')
    : specialty;
  const followUp = item?.follow_up || appointment?.follow_up || {};
  return {
    id: String(id),
    appointmentId: ids.appointmentId || ids.consultationId,
    consultationId: ids.consultationId,
    bookingCode: pickBookingCode(appointment, item),
    doctorId,
    doctorName: doctorDisplayName(doctor),
    image: doctorImage(doctor) || doctorImage(item),
    specialty,
    experience: doctorExperience(doctor),
    city: '',
    country: 'India',
    consultationType: String(
      appointment?.consultation_type || item?.consultation_type || '',
    ).trim(),
    therapies,
    date:
      appointment?.appointment_date ||
      item?.appointment_date ||
      item?.date ||
      '',
    time: appointment?.start_time || item?.start_time || item?.time || '',
    endTime: appointment?.end_time || item?.end_time || '',
    status: String(
      appointment?.appointment_status || item?.appointment_status || item?.status || '',
    ),
    call_status: String(
      appointment?.call_status || item?.call_status || item?.rawData?.call_status || '',
    ),
    concern: item?.concern || appointment?.concern || '',
    patientId: String(patient?.id ?? patient?.patient_id ?? appointment?.patient_id ?? '').trim(),
    patientName: String(
      patient?.patient_name || patient?.full_name || patient?.name || '',
    ).trim(),
    followUpDate: pickFollowUpDate(followUp, item),
    hasPrescription: Boolean(
      item?.has_prescription ||
        item?.is_prescribed ||
        item?.prescription_id ||
        appointment?.prescription_id ||
        appointment?.prescription ||
        item?.prescription,
    ),
    raw: item,
  };
};
