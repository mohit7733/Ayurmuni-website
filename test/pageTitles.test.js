import { describe, expect, it } from 'vitest';
import { HOME_TITLE, catalogPackSize, catalogPageTitle, pageTitle } from '../src/site/pageTitles.js';

describe('page titles', () => {
  it('keeps the home title and names the other main pages', () => {
    expect(pageTitle('/')).toBe(HOME_TITLE);
    expect(pageTitle('/home')).toBe(HOME_TITLE);
    expect(pageTitle('/products')).toBe('Ayurvedic Skincare & Haircare Products | Ayurmuni');
    expect(pageTitle('/products/category')).toBe(pageTitle('/products'));
    expect(pageTitle('/medicines')).toBe('Buy Ayurvedic Medicines Online | Ayurmuni');
    expect(pageTitle('/consult')).toBe('Online Ayurvedic Doctor Consultation | Ayurmuni');
    expect(pageTitle('/consult/doctors')).toBe('Our Ayurveda Doctors | Ayurmuni');
    expect(pageTitle('/assessment-prakriti')).toBe('Prakriti Test Online | Ayurmuni');
    expect(pageTitle('/packages')).toBe('Ayurvedic Care Plans & Packages | Ayurmuni');
    expect(pageTitle('/diet')).toBe('Personalised Ayurvedic Diet Plans | Ayurmuni');
    expect(pageTitle('/yoga')).toBe('Guided Yoga Practices | Ayurmuni');
    expect(pageTitle('/about')).toBe('About Ayurmuni');
    expect(pageTitle('/contact')).toBe('Contact Us | Ayurmuni');
    expect(pageTitle('/profile/legal-policies')).toBe('Terms, Returns & Privacy Policies | Ayurmuni');
    expect(pageTitle('/login')).toBe('Sign In | Ayurmuni');
  });

  it('leaves product pages for the product name', () => {
    expect(pageTitle('/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe')).toBe('');
  });

  it('builds product and medicine titles from name, pack size, and brand', () => {
    expect(catalogPackSize({ size: '100', weightage: 'g' })).toBe('100 g');
    expect(catalogPackSize({ size: '150 g', weightage: 'g' })).toBe('150 g');
    expect(
      catalogPageTitle({
        name: 'Vitamin-C Facial Cleanser',
        pack: '100 g',
        brand: 'Ayouthveda',
      }),
    ).toBe('Vitamin-C Facial Cleanser 100 g | Ayouthveda | Ayurmuni');
    expect(catalogPageTitle({ name: 'Triphala Powder', pack: '100 g' })).toBe(
      'Triphala Powder 100 g | Ayurmuni',
    );
  });
});
