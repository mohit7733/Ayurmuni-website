import { getDietPlanCoverUrl } from '../diet/utils';
import { BaseUrl } from '../config/key';

const absolutizeMediaUrl = (value) => {
  const uri = String(value || '').trim();
  if (!uri || /example\.com|placeholder/i.test(uri)) return '';
  if (/^https?:\/\//i.test(uri)) return uri;
  if (uri.startsWith('//')) return `https:${uri}`;
  const base = String(BaseUrl.base_url || '').replace(/\/$/, '');
  if (!base) return uri;
  return uri.startsWith('/') ? `${base}${uri}` : `${base}/${uri}`;
};

export const normalizeApiList = (response) => {
  if (response?.success === false) return [];
  const data = response?.data;
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const key of [
      'results',
      'products',
      'medicines',
      'suggested',
      'suggested_products',
      'suggested_medicines',
      'categories',
      'product_categories',
      'health_categories',
      'health_diseases',
      'diseases',
      'items',
      'diet_plans',
      'plans',
      'sessions',
      'yoga_sessions',
      'subcategories',
      'children',
    ]) {
      if (Array.isArray(data[key])) return data[key];
    }
  }
  if (Array.isArray(response?.results)) return response.results;
  if (Array.isArray(response)) return response;
  const numericKeys = Object.keys(response || {})
    .filter((key) => /^\d+$/.test(key))
    .sort((a, b) => Number(a) - Number(b));
  if (numericKeys.length) {
    return numericKeys.map((key) => response[key]).filter(Boolean);
  }
  return [];
};

const mediaUri = (value) => {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  return String(
    value.media_url || value.url || value.uri || value.image_url || value.file_url || value.path || '',
  ).trim();
};

export const resolveImageUrl = (item) => {
  if (typeof item === 'string') return absolutizeMediaUrl(item);
  if (!item || typeof item !== 'object') return '';
  const candidates = [
    item?.cover_image,
    item?.image_url,
    item?.thumbnail_url,
    item?.profile_image,
    item?.doctor_image,
    item?.profile_picture,
    item?.avatar,
    item?.photo,
    item?.doctor_profile_image,
    item?.image,
    item?.icon_url,
    item?.media_url,
    item?.banner_image,
  ];
  for (const value of candidates) {
    const uri = mediaUri(value);
    if (uri && !/example\.com|placeholder/i.test(uri)) {
      return absolutizeMediaUrl(uri);
    }
  }
  // Wishlist / catalog often only send images in `media: [{ media_url, media_type }]`.
  const mediaList = Array.isArray(item?.media)
    ? item.media
    : Array.isArray(item?.images)
      ? item.images
      : [];
  if (mediaList.length) {
    const preferred =
      mediaList.find((entry) => {
        const type = String(entry?.media_type || entry?.type || '').toLowerCase();
        return !type || type.startsWith('image');
      }) || mediaList[0];
    const uri = mediaUri(preferred);
    if (uri && !/example\.com|placeholder/i.test(uri)) {
      return absolutizeMediaUrl(uri);
    }
  }
  return '';
};

export const mapCatalogProductItem = (item) => {
  if (!item || typeof item !== 'object') return null;
  const nestedProduct =
    item.product && typeof item.product === 'object' ? item.product : null;
  const variants = Array.isArray(item.variants)
    ? item.variants
    : Array.isArray(nestedProduct?.variants)
      ? nestedProduct.variants
      : [];
  const def =
    variants.find((v) => v?.is_default) ||
    variants[0] ||
    item.variant ||
    nestedProduct ||
    {};
  const variantId =
    item.variant_id ?? def.variant_id ?? def.id ?? nestedProduct?.variant_id ?? null;
  const productId =
    item.id ?? item.product_id ?? nestedProduct?.id ?? def.product_id;
  const name = String(
    item.name ||
      item.product_name ||
      item.title ||
      nestedProduct?.name ||
      def.name ||
      '',
  ).trim();
  if (!variantId && !productId) return null;
  return {
    ...nestedProduct,
    ...def,
    ...item,
    id: productId ?? variantId,
    variant_id: variantId ?? productId,
    name: name || 'Product',
    selling_price:
      def.selling_price ?? item.selling_price ?? item.price ?? nestedProduct?.selling_price,
    mrp: def.mrp ?? item.mrp ?? nestedProduct?.mrp,
    image_url: resolveImageUrl(def) || resolveImageUrl(item) || resolveImageUrl(nestedProduct),
  };
};

/** Parse Super Admin health `symptoms` from array, JSON string, or comma-separated text. */
export const parseHealthSymptoms = (raw) => {
  const toList = (arr) =>
    arr
      .map((entry) => {
        if (entry == null) return '';
        if (typeof entry === 'string') return entry.trim();
        if (typeof entry === 'object') {
          return String(
            entry.name || entry.symptom || entry.title || entry.label || entry.text || '',
          ).trim();
        }
        return String(entry).trim();
      })
      .filter(Boolean);

  if (Array.isArray(raw)) return toList(raw);

  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return toList(parsed);
    } catch {
      /* plain text */
    }
    return raw
      .split(/[\n,|•]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  return [];
};

export const mapProductCategory = (item) => ({
  id: String(
    item?.id ??
      item?.health_disease_id ??
      item?.product_category_id ??
      item?.category_id ??
      item?.health_category_id ??
      '',
  ),
  name: String(
    item?.name ??
      item?.disease_name ??
      item?.category_name ??
      item?.title ??
      'Category',
  ),
  description: String(
    item?.description ??
      item?.short_description ??
      item?.category_description ??
      item?.desc ??
      item?.about ??
      '',
  ).trim(),
  subscription: String(
    item?.subscription ??
      item?.subscription_text ??
      item?.subtitle ??
      item?.tagline ??
      item?.short_title ??
      '',
  ).trim(),
  symptoms: parseHealthSymptoms(
    item?.symptoms ?? item?.symptom_list ?? item?.common_symptoms ?? item?.symptoms_list,
  ),
  image_url: resolveImageUrl(item),
  parent_id:
    item?.parent_id != null
      ? String(item.parent_id)
      : item?.health_category_id != null
        ? String(item.health_category_id)
        : item?.service_category_id != null
          ? String(item.service_category_id)
          : item?.category_id != null
            ? String(item.category_id)
            : undefined,
});

export const mapDietPlanForHome = (item) => ({
  ...item,
  id: String(item?.id ?? ''),
  title: String(item?.name ?? 'Diet Plan'),
  name: String(item?.name ?? 'Diet Plan'),
  short_description: String(item?.season || item?.subtitle || item?.short_description || '').trim(),
  thumbnail_url:
    getDietPlanCoverUrl(item) ||
    absolutizeMediaUrl(item?.thumbnail_url || item?.image_url || ''),
  type: 'diet',
});

export {
  mapYogaSessionForList,
  normalizeYogaSessionList,
} from '../yoga/utils';

export const formatRupee = (value, options) => {
  if (value == null || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  // Zero amounts stay blank — callers that need a visible ₹0 can pass { showZero: true }.
  if (Math.round(Math.abs(n) * 100) === 0 && !options?.showZero) return '';
  const decimals = options?.decimals;
  if (typeof decimals === 'number') {
    // Never pad .00: ₹999, or ₹999.5 when paise exist.
    return `₹${n.toLocaleString('en-IN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals,
    })}`;
  }
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};

/**
 * Plan and paid amounts. Paise stay paise: 0.99 is ₹0.99, never a second figure of ₹1.
 * A whole rupee ("10.00") stays ₹10. Zero returns blank.
 */
export const formatExactRupee = (value) => {
  if (value == null || value === '') return '';
  const n = Number(String(value).trim().replace(/,/g, '').replace(/^₹/, ''));
  if (!Number.isFinite(n)) return '';
  const cents = Math.round(Math.abs(n) * 100);
  if (cents === 0) return '';
  if (cents % 100 === 0) return formatRupee(n);
  return formatRupee(n, { decimals: 2 });
};

/** Consultation amounts. Whole rupees as ₹999; paise only when needed; blank for 0. */
export const formatConsultationAmount = (value) => formatExactRupee(value);

export const doctorDisplayName = (item) =>
  String(
    item?.doctor_name ||
      item?.full_name ||
      item?.name ||
      [item?.first_name, item?.last_name].filter(Boolean).join(' ') ||
      'Doctor',
  ).trim() || 'Doctor';

const toFeeNumber = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Global fee when it is above 0, otherwise the doctor's own consultation_fee. */
export const consultationFeeAmount = (item) => {
  const globalCandidates = [
    item?.configurations?.consultation?.global_fee,
    item?.configurations?.consultation?.fee?.global_fee,
    item?.configuration?.consultation?.global_fee,
    item?.configuration?.consultation?.fee?.global_fee,
    item?.doctor?.configurations?.consultation?.global_fee,
    item?.doctor?.configurations?.consultation?.fee?.global_fee,
    item?.global_fee,
  ];
  for (const raw of globalCandidates) {
    const fee = toFeeNumber(raw);
    if (fee != null && fee > 0) return fee;
  }
  const own = toFeeNumber(item?.consultation_fee ?? item?.consult_fee ?? item?.fee);
  return own != null && own >= 0 ? own : 0;
};

export const doctorFeeLabel = (item) => formatConsultationAmount(consultationFeeAmount(item));

const readMediaField = (value) => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (!value || typeof value !== 'object') return '';
  return String(
    value.media_url || value.url || value.image_url || value.file_url || value.path || '',
  ).trim();
};

export const getBannerImageUri = (item) => {
  if (typeof item === 'string') return absolutizeMediaUrl(item);

  const fromResolve = resolveImageUrl(item);
  if (fromResolve) return absolutizeMediaUrl(fromResolve);

  const nestedImage = readMediaField(item?.image);
  const nestedBanner = readMediaField(item?.banner_image);
  const nestedWeb = readMediaField(item?.web_image);
  const nestedDesktop = readMediaField(item?.desktop_image);
  const nestedMobile = readMediaField(item?.mobile_image);

  const uri =
    item?.media_url ||
    item?.image_url ||
    item?.banner_url ||
    item?.app_image ||
    item?.thumbnail_url ||
    item?.file_url ||
    nestedImage ||
    nestedBanner ||
    nestedWeb ||
    nestedDesktop ||
    nestedMobile ||
    item?.url ||
    item?.cover_image?.media_url ||
    readMediaField(item?.cover_image) ||
    '';
  return absolutizeMediaUrl(uri);
};

export const isBannerActive = (item) => {
  const visible = item?.is_active ?? item?.visible ?? item?.is_visible;
  return !(visible === false || visible === 0 || visible === '0');
};
