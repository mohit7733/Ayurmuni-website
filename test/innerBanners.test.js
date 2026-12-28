import { describe, expect, it } from 'vitest';
import { filterBannersForScreen } from '../src/services/bannerService';
import { getServiceCategoryId, resolveBannerNavigation } from '../src/home/serviceCategories';

const banners = [
  {
    id: 'care',
    image_url: 'https://example.com/care.png',
    redirect_url: 'PackagesScreen',
    service_category_id: 'care-id',
    service_category_code: 'CAREP',
  },
  {
    id: 'doctor',
    image_url: 'https://example.com/doctor.png',
    redirect_url: 'generalconsultationScreen',
    service_category_id: 'doctor-id',
    service_category_code: 'YOGAA',
  },
  {
    id: 'medicine',
    image_url: 'https://example.com/medicine.png',
    redirect_url: 'MedicineScreen',
    service_category_id: 'medicine-id',
    service_category_code: 'MEDIC',
  },
];

describe('inner section banners', () => {
  it('keeps only the banners for the open service, same as the app', () => {
    expect(filterBannersForScreen(banners, 'consult', 'doctor-id').map((item) => item.id)).toEqual(['doctor']);
    expect(filterBannersForScreen(banners, 'packages', 'care-id').map((item) => item.id)).toEqual(['care']);
    expect(filterBannersForScreen(banners, 'medicine', 'medicine-id').map((item) => item.id)).toEqual(['medicine']);
    expect(filterBannersForScreen(banners, 'product', 'product-id')).toEqual([]);
    expect(filterBannersForScreen(banners, 'yoga', 'yoga-id')).toEqual([]);
  });

  it('matches a service by category id even when the CMS code is reused', () => {
    const categories = [
      { id: 'doctor-id', name: 'Doctor', code: 'YOGAA' },
      { id: 'care-id', name: 'Care Plan', code: 'CAREP' },
      { id: 'yoga-id', name: 'Yoga', code: 'EEEEE' },
    ];
    expect(getServiceCategoryId(categories, 'consult')).toBe('doctor-id');
    expect(getServiceCategoryId(categories, 'packages')).toBe('care-id');
    expect(getServiceCategoryId(categories, 'yoga')).toBe('yoga-id');
  });

  it('opens the general consultation page from a general consultation banner', () => {
    expect(resolveBannerNavigation(banners[1])).toEqual({
      path: '/consult/general-consultation',
      external: false,
    });
    expect(resolveBannerNavigation(banners[0])).toEqual({ path: '/packages', external: false });
  });
});
