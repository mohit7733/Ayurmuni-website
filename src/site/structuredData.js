import { canonicalOrigin } from './canonical.js';
import { apiBaseUrl, readCatalogProduct } from './httpStatus.js';
import { normalizePathname } from './spaRoutes.js';
import { contentIdForKey } from './contentIndex.js';
import {
  SOCIAL_LINKS,
  SUPPORT_EMAIL,
  SUPPORT_PHONE_DISPLAY,
} from './support.js';

const FETCH_TIMEOUT_MS = 2500;

const PAGE_LABELS = {
  '/about': 'About',
  '/contact': 'Contact',
  '/assessment-prakriti': 'Prakriti test',
  '/consult': 'Consult',
  '/consult/doctors': 'Doctors',
  '/consult/general-consultation': 'General Consultation',
  '/consult/general': 'General Consultation',
  '/products': 'Products',
  '/medicines': 'Medicines',
  '/packages': 'Packages',
  '/yoga': 'Yoga',
  '/panchakarma': 'Panchakarma',
  '/search': 'Search',
  '/policies/privacy-policy': 'Privacy Policy',
  '/policies/terms-policy': 'Terms',
  '/policies/return-policy': 'Return Policy',
  '/policies/shipping-policy': 'Shipping Policy',
  '/policies/refund-policy': 'Refund Policy',
  '/policies/cancellation-policy': 'Cancellation Policy',
  '/policies/editorial-policy': 'Editorial Policy',
  '/policies/grievance-policy': 'Grievance Policy',
  '/policies/account-deletion-policy': 'Account Deletion',
  '/policies/medical-disclaimer-policy': 'Medical Disclaimer',
  '/app/privacy-policy': 'Privacy Policy',
  '/app/terms-conditions': 'Terms & Conditions',
  '/app/delete-account': 'Delete Account',
  '/app/data-safety': 'Data Safety',
  '/network-error': 'Network error',
  '/policy-accept': 'Policy accept',
  '/assessment': 'Assessment',
  '/assessment-medical': 'Medical assessment',
  '/medical-history': 'Medical history',
  '/complete-details': 'Complete details',
};

const BREADCRUMB_HIDDEN_PREFIXES = ['/login', '/otp', '/welcome', '/onboarding', '/access-mode'];

export const showsBreadcrumb = (pathname) => {
  const path = normalizePathname(pathname);
  if (path === '/' || path === '/home') return false;
  return !BREADCRUMB_HIDDEN_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
};

const textOf = (value) => (typeof value === 'string' ? value.trim() : '');

const absoluteUrl = (origin, pathname) => {
  const base = canonicalOrigin(origin).replace(/\/+$/, '');
  const path = normalizePathname(pathname);
  return path === '/' ? `${base}/` : `${base}${path}`;
};

const fetchJson = async (url, { fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const variantOf = (product, variantId) => {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const id = String(variantId ?? '').trim();
  return (
    variants.find((item) => String(item?.id ?? '') === id || String(item?.variant_id ?? '') === id) ||
    variants.find((item) => item?.is_default) ||
    variants[0] ||
    null
  );
};

const productImage = (variant) => {
  const cover = textOf(variant?.cover_image?.media_url || variant?.image_url || variant?.media_url);
  if (cover) return cover;
  const media = Array.isArray(variant?.media) ? variant.media : [];
  const image = media.find((item) => textOf(item?.media_url) && String(item?.media_type || 'image').toLowerCase() === 'image');
  return textOf(image?.media_url);
};

const inStock = (variant) => {
  if (!variant || typeof variant !== 'object') return false;
  if (variant.out_of_stock === true || variant.is_out_of_stock === true) return false;
  const qty = Number(variant.quantity ?? variant.stock_qty ?? variant.stock);
  if (Number.isFinite(qty) && qty <= 0) return false;
  return true;
};

const doctorName = (doctor) => {
  const raw = textOf(
    doctor?.full_name || doctor?.name || [doctor?.first_name, doctor?.last_name].filter(Boolean).join(' '),
  );
  if (!raw) return '';
  return /^dr\.?\s/i.test(raw) ? raw : `Dr. ${raw}`;
};

const readDoctor = (body, doctorId) => {
  if (!body || body.success === false) return null;
  const data = body.data ?? body;
  const doctor = Array.isArray(data?.results) ? data.results[0] : Array.isArray(data) ? data[0] : data;
  if (!doctor || typeof doctor !== 'object') return null;
  const id = String(doctor.doctor_id ?? doctor.id ?? '').trim();
  if (doctorId && id && id !== String(doctorId)) return null;
  return doctorName(doctor) ? doctor : null;
};

export const breadcrumbTrail = (pathname, currentLabel = '') => {
  const path = normalizePathname(pathname);
  if (path === '/') return [];
  const crumbs = [{ name: 'Home', path: '/' }];
  const product = path.match(/^\/products\/([^/]+)$/);
  const medicine = path.match(/^\/medicines\/([^/]+)$/);
  const doctor = path.match(/^\/consult\/doctors\/([^/]+)$/);
  const policy = path.match(/^\/policies\/([^/]+)$/);

  if (product) {
    crumbs.push({ name: 'Products', path: '/products' });
    crumbs.push({ name: currentLabel || 'Product', path });
    return crumbs;
  }
  if (medicine) {
    crumbs.push({ name: 'Medicines', path: '/medicines' });
    crumbs.push({ name: currentLabel || 'Medicine', path });
    return crumbs;
  }
  if (doctor) {
    crumbs.push({ name: 'Doctors', path: '/consult/doctors' });
    crumbs.push({ name: currentLabel || 'Doctor', path });
    return crumbs;
  }
  if (path.startsWith('/consult/doctors/')) {
    crumbs.push({ name: 'Doctors', path: '/consult/doctors' });
  }
  if (policy) {
    crumbs.push({ name: PAGE_LABELS[path] || 'Policy', path });
    return crumbs;
  }
  crumbs.push({ name: currentLabel || PAGE_LABELS[path] || path.split('/').filter(Boolean).slice(-1)[0], path });
  return crumbs;
};

const breadcrumbSchema = (origin, pathname, currentLabel) => {
  const crumbs = breadcrumbTrail(pathname, currentLabel);
  if (!crumbs.length) return null;
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(origin, crumb.path),
    })),
  };
};

const organizationSchema = (origin) => {
  const base = canonicalOrigin(origin).replace(/\/+$/, '');
  return {
    '@type': 'OnlineStore',
    name: 'Ayurmuni',
    url: `${base}/`,
    logo: `${base}/greenlogo.png`,
    email: SUPPORT_EMAIL,
    telephone: SUPPORT_PHONE_DISPLAY,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: SUPPORT_EMAIL,
      telephone: SUPPORT_PHONE_DISPLAY,
      areaServed: 'IN',
    },
    sameAs: SOCIAL_LINKS.map((item) => item.href),
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      merchantReturnLink: `${base}/policies/return-policy`,
    },
  };
};

const websiteSchema = (origin) => {
  const base = canonicalOrigin(origin).replace(/\/+$/, '');
  return {
    '@type': 'WebSite',
    name: 'Ayurmuni',
    url: `${base}/`,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${base}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
};

const productSchema = (origin, pathname, product, variantId) => {
  const variant = variantOf(product, variantId);
  const name = textOf(product?.name || product?.product_name);
  if (!name) return null;
  const price = Number(variant?.selling_price ?? variant?.price ?? product?.selling_price);
  const brand = textOf(product?.brand_name);
  const image = productImage(variant);
  const description = textOf(product?.short_description || product?.full_description);
  const rating = Number(variant?.avg_rating ?? product?.avg_rating ?? product?.rating);
  const reviewCount = Number(variant?.total_reviews ?? product?.review_count ?? product?.reviews_count ?? (Array.isArray(product?.reviews) ? product.reviews.length : 0));
  const returnable = Boolean(variant?.is_returnable || Number(variant?.returnable_days) > 0);
  const returnDays = Number(variant?.returnable_days) || 7;
  const schema = {
    '@type': 'Product',
    name,
    url: absoluteUrl(origin, pathname),
    description: description || undefined,
    image: image || undefined,
    brand: brand ? { '@type': 'Brand', name: brand } : undefined,
    offers: Number.isFinite(price) && price > 0
      ? {
          '@type': 'Offer',
          url: absoluteUrl(origin, pathname),
          priceCurrency: 'INR',
          price: String(price),
          availability: inStock(variant) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          hasMerchantReturnPolicy: {
            '@type': 'MerchantReturnPolicy',
            applicableCountry: 'IN',
            returnPolicyCategory: returnable
              ? 'https://schema.org/MerchantReturnFiniteReturnWindow'
              : 'https://schema.org/MerchantReturnNotPermitted',
            ...(returnable ? { merchantReturnDays: returnDays } : {}),
            merchantReturnLink: `${canonicalOrigin(origin).replace(/\/+$/, '')}/policies/return-policy`,
          },
          shippingDetails: {
            '@type': 'OfferShippingDetails',
            shippingRate: {
              '@type': 'MonetaryAmount',
              value: variant?.is_free_shipping ? '0' : String(Number(variant?.shipping_amount) || 0),
              currency: 'INR',
            },
            deliveryTime: {
              '@type': 'ShippingDeliveryTime',
              handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
              transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 1, unitCode: 'DAY' },
            },
          },
        }
      : undefined,
  };
  if (rating > 0 && reviewCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: String(rating),
      reviewCount: String(reviewCount),
    };
  }
  return schema;
};

const doctorSchema = (origin, pathname, doctor) => {
  const name = doctorName(doctor);
  if (!name) return null;
  const qualification = textOf(doctor?.qualification || doctor?.designation || doctor?.degree);
  const image = textOf(doctor?.profile_image || doctor?.doctor_image || doctor?.profile_picture);
  return {
    '@type': 'ProfilePage',
    url: absoluteUrl(origin, pathname),
    mainEntity: {
      '@type': 'Person',
      name,
      url: absoluteUrl(origin, pathname),
      image: image || undefined,
      jobTitle: 'Ayurveda doctor',
      description: qualification || undefined,
      worksFor: {
        '@type': 'OnlineStore',
        name: 'Ayurmuni',
        url: `${canonicalOrigin(origin).replace(/\/+$/, '')}/`,
      },
    },
  };
};

export async function buildStructuredData(pathname, { origin, apiBase, fetchImpl = fetch, body, variantId } = {}) {
  const path = normalizePathname(pathname);
  const graph = [];
  let currentLabel = '';

  if (path === '/') {
    graph.push(organizationSchema(origin), websiteSchema(origin));
  }

  const productMatch = path.match(/^\/(products|medicines)\/([^/]+)$/);
  if (productMatch) {
    const id = String(variantId || '').trim() || productMatch[2];
    const payload =
      body ||
      (await fetchJson(
        `${apiBaseUrl(apiBase)}customers/products/?variant_id=${encodeURIComponent(id)}`,
        { fetchImpl },
      ));
    const product = readCatalogProduct(payload);
    const schema = product ? productSchema(origin, path, product, id) : null;
    if (schema) {
      graph.push(schema);
      currentLabel = schema.name;
    }
  }

  const doctorMatch = path.match(/^\/consult\/doctors\/([^/]+)$/);
  if (doctorMatch) {
    const doctorId = await contentIdForKey('doctor', doctorMatch[1], { apiBase, fetchImpl });
    const payload = await fetchJson(
      `${apiBaseUrl(apiBase)}customers/doctors/?id=${encodeURIComponent(doctorId)}`,
      { fetchImpl },
    );
    const doctor = readDoctor(payload, doctorId);
    const schema = doctor ? doctorSchema(origin, path, doctor) : null;
    if (schema) {
      graph.push(schema);
      currentLabel = schema.mainEntity.name;
    }
  }

  const crumbs = showsBreadcrumb(path) ? breadcrumbSchema(origin, path, currentLabel) : null;
  if (crumbs) graph.push(crumbs);
  if (!graph.length) return null;
  return { '@context': 'https://schema.org', '@graph': graph };
}

export const injectStructuredData = (html, data) => {
  if (!data) return String(html || '');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const tag = `<script type="application/ld+json" id="ayurmuni-schema">${json}</script>`;
  const source = String(html || '').replace(/<script type="application\/ld\+json" id="ayurmuni-schema">[\s\S]*?<\/script>/i, '');
  if (/<\/head>/i.test(source)) return source.replace(/<\/head>/i, `    ${tag}\n  </head>`);
  return `${tag}${source}`;
};
