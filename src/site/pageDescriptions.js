import { canonicalPathname } from './canonical.js';
import { normalizePathname } from './spaRoutes.js';

/** Google descriptions for the main pages. Product pages use the short line on the page. */
export const PAGE_DESCRIPTIONS = {
  '/': 'Consult Ayurveda doctors online, order certified Ayurvedic medicines and get care personalised to your Prakriti.',
  '/products': 'Shop Ayurvedic face washes, creams, shampoos and hair oils from trusted brands. Delivered across Delhi NCR.',
  '/medicines': 'Certified Ayurvedic medicines from brands like Baidyanath, Himalaya and Zandu. Delivered across Delhi NCR.',
  '/consult': 'Talk to an Ayurveda doctor on video from anywhere in India. Consultations at ₹999.',
  '/consult/general-consultation': 'Find Ayurveda doctors for a general consultation and book a video consultation.',
  '/consult/doctors': "See each doctor's qualifications, experience and availability, then book a video consultation.",
  '/assessment-prakriti': 'Find out your Vata, Pitta and Kapha balance in 3–5 minutes.',
  '/packages': 'Care plans with doctor consultations, diet guidance and follow-ups, personalised to you.',
  '/yoga': 'Short guided yoga videos for beginner and intermediate levels.',
  '/about': 'How Ayurmuni makes personalised Ayurveda easy to access and trust.',
  '/contact': 'Call, WhatsApp or email Ayurmuni support, Mon–Sat, 9 am–7 pm.',
};

export const pageDescription = (pathname) => {
  const path = canonicalPathname(normalizePathname(pathname));
  return PAGE_DESCRIPTIONS[path] || '';
};

export const setMetaDescription = (description) => {
  const content = String(description || '').trim();
  if (!content || typeof document === 'undefined') return;
  let tag = document.querySelector('meta[name="description"]');
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('name', 'description');
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
};
