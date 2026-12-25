import { describe, expect, it } from 'vitest';
import {
  concernSectionTitles,
  hasSelectedHealthDiseases,
  homeSectionTitles,
  SECTION_TITLES,
} from '../src/content/sectionTitles.js';

describe('hasSelectedHealthDiseases', () => {
  it('is false for guests and empty profiles', () => {
    expect(hasSelectedHealthDiseases(null)).toBe(false);
    expect(hasSelectedHealthDiseases({})).toBe(false);
    expect(hasSelectedHealthDiseases({ health_disease_ids: [], health_diseases: [] })).toBe(false);
  });

  it('matches the app flags used after a health-disease selection', () => {
    expect(hasSelectedHealthDiseases({ has_health_diseases: true })).toBe(true);
    expect(hasSelectedHealthDiseases({ health_disease_ids: ['11'] })).toBe(true);
    expect(hasSelectedHealthDiseases({ health_diseases: [{ id: '11', name: 'Diabetes' }] })).toBe(true);
  });
});

describe('homeSectionTitles', () => {
  it('uses the default app names when no disease is selected', () => {
    expect(homeSectionTitles(false)).toEqual({
      doctors: 'Meet Our Doctors',
      medicines: 'Shop by Medicine',
      products: 'Shop by product',
      yoga: 'Yoga for You',
      diet: 'Diet for You',
    });
  });

  it('uses Suggested names after a health-disease selection', () => {
    expect(homeSectionTitles({ health_disease_ids: ['11'] })).toEqual({
      doctors: SECTION_TITLES.home.doctors.personalized,
      medicines: SECTION_TITLES.home.medicines.personalized,
      products: SECTION_TITLES.home.products.personalized,
      yoga: SECTION_TITLES.home.yoga.personalized,
      diet: SECTION_TITLES.home.diet.personalized,
    });
  });
});

describe('concernSectionTitles', () => {
  it('uses the concern name until a disease is selected', () => {
    expect(concernSectionTitles({ categoryName: 'Digestive Care' })).toEqual({
      doctors: 'Digestive Care Doctors',
      medicines: 'Digestive Care Medicines',
      products: 'Digestive Care Products',
      diet: 'Digestive Care Diet Plans',
      yoga: 'Digestive Care Yoga',
    });
  });

  it('personalizes medicines, products, diet and yoga with the selected disease', () => {
    expect(
      concernSectionTitles({ categoryName: 'Digestive Care', diseaseName: 'Acidity' }),
    ).toEqual({
      doctors: 'Digestive Care Doctors',
      medicines: 'Acidity Medicines',
      products: 'Acidity Products',
      diet: 'Acidity Diet Plans',
      yoga: 'Acidity Yoga',
    });
  });

  it('falls back to Related and General Products like the app', () => {
    expect(concernSectionTitles({ generalProducts: true })).toEqual({
      doctors: 'Related Doctors',
      medicines: 'Related Medicines',
      products: 'General Products',
      diet: 'Related Diet Plans',
      yoga: 'Related Yoga',
    });
  });
});
