/**
 * Public SPA paths. Keep this list aligned with <Route path> entries in App.jsx.
 * The HTTP layer uses it so unknown URLs can return 404 instead of a soft 200.
 */

export const STATIC_SPA_PATHS = [
  '/',
  '/welcome',
  '/login',
  '/otp',
  '/access-mode',
  '/onboarding',
  '/policy-accept',
  '/policies',
  '/policy-detail',
  '/terms',
  '/app/privacy-policy',
  '/app/terms-conditions',
  '/app/delete-account',
  '/app/data-safety',
  '/network-error',
  '/about',
  '/contact',
  '/assessment',
  '/assessment-prakriti',
  '/patient-faq',
  '/assessment-medical',
  '/medical-history',
  '/prakriti-profile',
  '/complete-details',
  '/home',
  '/profile/faq',
  '/profile/privacy',
  '/profile/legal-policies',
  '/rate-doctor',
  '/rate',
  '/share-review',
  '/consult',
  '/consult/doctors',
  '/consult/general-consultation',
  '/consult/general',
  '/products',
  '/products/top',
  '/products/category',
  '/medicines',
  '/medicines/category',
  '/yoga',
  '/reviews',
  '/reviews/gallery',
  '/search',
  '/packages',
  '/panchakarma',
  '/diet',
  '/diet/weekly',
  '/mentor',
  '/notifications',
  '/cart',
  '/checkout',
  '/payment/return',
  '/order-confirmation',
  '/consult/history',
  '/consult/booking-confirm',
  '/consult/add-calendar',
  '/profile',
  '/profile/edit',
  '/profile/settings',
  '/profile/settings/notifications',
  '/location-picker',
  '/mentor/consult',
  '/mentor/checkout',
  '/mentor/order',
  '/mentor/refund',
  '/mentor/exchange',
  '/profile/addresses',
  '/profile/addresses/new',
  '/profile/appointments',
  '/profile/chats',
  '/share-experience',
  '/profile/orders',
  '/profile/wishlist',
  '/profile/plans',
  '/profile/diets',
  '/profile/favourite-doctors',
  '/profile/feedback',
  '/profile/patients',
  '/profile/patients/new',
  '/profile/records',
  '/profile/rewards',
  '/profile/payments',
  '/profile/video',
  '/medicines/prescription',
  '/medicines/prescription/verify',
  '/medicines/checkout',
  '/medicines/order-status',
];

const STATIC_SPA_PATH_SET = new Set(STATIC_SPA_PATHS);

/** Dynamic routes. Product/medicine detail paths need a catalog lookup. */
export const DYNAMIC_SPA_ROUTES = [
  { pattern: /^\/policies\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/faq\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/consult\/concern\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/consult\/doctors\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/consult\/doctors\/[^/]+\/slots$/, kind: 'spa' },
  { pattern: /^\/consult\/doctors\/[^/]+\/pay$/, kind: 'spa' },
  { pattern: /^\/consult\/doctors\/[^/]+\/slip$/, kind: 'spa' },
  { pattern: /^\/consult\/doctors\/[^/]+\/history$/, kind: 'spa' },
  { pattern: /^\/products\/([^/]+)$/, kind: 'product' },
  { pattern: /^\/medicines\/([^/]+)$/, kind: 'product' },
  { pattern: /^\/product\/([^/]+)$/, kind: 'product' },
  { pattern: /^\/medicine\/([^/]+)$/, kind: 'product' },
  { pattern: /^\/yoga\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/packages\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/diet\/[^/]+\/weekly$/, kind: 'spa' },
  { pattern: /^\/diet\/[^/]+\/meals\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/diet\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/prescriptions\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/addresses\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/appointments\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/chat\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/receipts\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/orders\/[^/]+\/return$/, kind: 'spa' },
  { pattern: /^\/profile\/orders\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/returns\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/patients\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/payments\/[^/]+$/, kind: 'spa' },
  { pattern: /^\/profile\/video\/[^/]+$/, kind: 'spa' },
];

export const normalizePathname = (pathname) => {
  let path = String(pathname || '/').split('?')[0].split('#')[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw path when the URL is malformed.
  }
  if (!path.startsWith('/')) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return path || '/';
};

export const isStaticAssetPath = (pathname) => {
  const path = normalizePathname(pathname);
  if (
    path.startsWith('/assets/') ||
    path.startsWith('/images/') ||
    path.startsWith('/fonts/') ||
    path.startsWith('/videos/') ||
    path.startsWith('/home/') ||
    path.startsWith('/src/') ||
    path.startsWith('/@') ||
    path.startsWith('/node_modules/')
  ) {
    return true;
  }
  return /\.[a-zA-Z0-9]+$/.test(path);
};

/**
 * @returns {{ kind: 'asset' | 'spa' | 'product' | 'missing', variantId?: string }}
 */
export const classifySpaPath = (pathname) => {
  if (isStaticAssetPath(pathname)) return { kind: 'asset' };
  const path = normalizePathname(pathname);
  if (STATIC_SPA_PATH_SET.has(path)) return { kind: 'spa' };
  for (const route of DYNAMIC_SPA_ROUTES) {
    const match = path.match(route.pattern);
    if (!match) continue;
    if (route.kind === 'product') {
      return { kind: 'product', variantId: match[1] };
    }
    return { kind: 'spa' };
  }
  return { kind: 'missing' };
};
