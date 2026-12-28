import { canonicalPathname } from './canonical.js';
import { normalizePathname } from './spaRoutes.js';

export const HOME_TITLE = 'Ayurmuni — Ayurveda consultations, medicines & wellness';

/** Browser titles for the main pages. Home keeps the current site title. */
export const PAGE_TITLES = {
  '/products': 'Ayurvedic Skincare & Haircare Products | Ayurmuni',
  '/medicines': 'Buy Ayurvedic Medicines Online | Ayurmuni',
  '/consult': 'Online Ayurvedic Doctor Consultation | Ayurmuni',
  '/consult/doctors': 'Our Ayurveda Doctors | Ayurmuni',
  '/consult/general-consultation': 'General Consultation | Ayurmuni',
  '/consult/general': 'General Consultation | Ayurmuni',
  '/assessment-prakriti': 'Prakriti Test Online | Ayurmuni',
  '/packages': 'Ayurvedic Care Plans & Packages | Ayurmuni',
  '/diet': 'Personalised Ayurvedic Diet Plans | Ayurmuni',
  '/yoga': 'Guided Yoga Practices | Ayurmuni',
  '/about': 'About Ayurmuni',
  '/contact': 'Contact Us | Ayurmuni',
  '/profile/legal-policies': 'Terms, Returns & Privacy Policies | Ayurmuni',
  '/login': 'Sign In | Ayurmuni',
};

export const pageTitle = (pathname) => {
  const path = canonicalPathname(normalizePathname(pathname));
  if (path === '/') return HOME_TITLE;
  return PAGE_TITLES[path] || '';
};

const textOf = (value) => String(value ?? '').trim();

/** Pack size for a product or medicine title, such as "100 g". */
export const catalogPackSize = (variant) => {
  const size = textOf(variant?.size);
  const weightage = textOf(variant?.weightage);
  if (!size) return weightage;
  if (!weightage) return size;
  const sizeLower = size.toLowerCase();
  const unitLower = weightage.toLowerCase();
  if (sizeLower === unitLower || sizeLower.endsWith(unitLower)) return size;
  return `${size} ${weightage}`;
};

/** Product name + pack size | Brand | Ayurmuni. Missing parts are left out. */
export const catalogPageTitle = ({ name, pack, brand } = {}) => {
  const productName = textOf(name);
  if (!productName) return '';
  const lead = [productName, textOf(pack)].filter(Boolean).join(' ');
  return [lead, textOf(brand), 'Ayurmuni'].filter(Boolean).join(' | ');
};
