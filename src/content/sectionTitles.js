/**
 * App-matching section titles. Edit this file to rename sections across the site.
 * Home rails switch to the personalized names after the customer selects health diseases.
 */

export const SECTION_TITLES = {
  healthConcerns: 'Health Concerns',
  trustedBrands: 'Trusted Brands',
  visitedDoctors: 'Visited Doctors',
  recentOrders: 'Recent Orders',
  recentConsultations: 'Recent Consultations',
  consultByConcern: 'Consult by Concern',
  generalConsultation: 'General Consultation',
  topDoctors: 'Top Doctors',
  shopByCategory: 'Shop by Category',
  shopByConcern: 'Shop by Concern',
  allProducts: 'All Products',
  allMedicines: 'All Medicines',
  trendingNow: 'Trending Now',
  featuredProducts: 'Featured Products',
  recentlyViewed: 'Recently Viewed',
  carePlanPackages: 'Care Plans',
  suggestedProducts: 'Suggested Products',
  generalProducts: 'General Products',
  related: 'Related',

  home: {
    doctors: { default: 'Meet Our Doctors', personalized: 'Suggested Doctors' },
    medicines: { default: 'Shop by Medicine', personalized: 'Suggested Medicines' },
    products: { default: 'Shop by product', personalized: 'Suggested Products' },
    yoga: { default: 'Yoga for You', personalized: 'Suggested Yoga' },
    diet: { default: 'Diet for You', personalized: 'Suggested Diet' },
  },
};

/** Same rule the app uses on HomePage. */
export const hasSelectedHealthDiseases = (customer) => {
  if (!customer || typeof customer !== 'object') return false;
  const ids = Array.isArray(customer.health_disease_ids) ? customer.health_disease_ids : [];
  const objects = Array.isArray(customer.health_diseases) ? customer.health_diseases : [];
  return customer.has_health_diseases === true || ids.length > 0 || objects.length > 0;
};

export const homeSectionTitles = (customerOrFlag) => {
  const personalized =
    typeof customerOrFlag === 'boolean'
      ? customerOrFlag
      : hasSelectedHealthDiseases(customerOrFlag);
  const pick = (pair) => (personalized ? pair.personalized : pair.default);
  return {
    doctors: pick(SECTION_TITLES.home.doctors),
    medicines: pick(SECTION_TITLES.home.medicines),
    products: pick(SECTION_TITLES.home.products),
    yoga: pick(SECTION_TITLES.home.yoga),
    diet: pick(SECTION_TITLES.home.diet),
  };
};

/** Concern page titles match the app CategoryDoctor screen. */
export const concernSectionTitles = ({
  categoryName,
  diseaseName,
  generalProducts = false,
} = {}) => {
  const related = String(categoryName || '').trim() || SECTION_TITLES.related;
  const scope = String(diseaseName || '').trim() || related;
  return {
    doctors: `${related} Doctors`,
    medicines: `${scope} Medicines`,
    products: generalProducts ? SECTION_TITLES.generalProducts : `${scope} Products`,
    diet: `${scope} Diet Plans`,
    yoga: `${scope} Yoga`,
  };
};
