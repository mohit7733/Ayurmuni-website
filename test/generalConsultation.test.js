import { describe, expect, it } from 'vitest';
import { selectGeneralConsultationDoctors } from '../src/consult/generalConsultation';
import { resolveBannerNavigation } from '../src/home/serviceCategories';
import { classifySpaPath } from '../src/site/spaRoutes';

describe('general consultation', () => {
  it('keeps general consultation doctors and puts available doctors first', () => {
    const doctors = [
      { id: 1, is_general_consultation: true, is_available: false },
      { id: 2, is_general_consultation: false, is_available: true },
      { id: 3, is_general_consultation: 'true', available_slots_count: 2 },
      { id: 4, doctor: { is_general_consultation: 1 }, available_slots_count: 5 },
      { id: 5, doctor_details: { is_general_consultation: '1' } },
    ];
    expect(
      selectGeneralConsultationDoctors({ data: { results: doctors } }).map((doctor) => doctor.id),
    ).toEqual([4, 3, 1, 5]);
  });

  it('uses the filtered API results when doctors have no flag', () => {
    const doctors = [{ id: 1 }, { id: 2 }];
    expect(selectGeneralConsultationDoctors({ data: { results: doctors } })).toEqual(doctors);
    expect(selectGeneralConsultationDoctors({ data: { results: [] } })).toEqual([]);
  });

  it('opens the public general consultation page from app links', () => {
    for (const redirect_url of [
      'generalconsultation',
      'generalconsultationScreen',
      'generalconsult',
      '/consult/general',
      '/consult/general-consultation',
    ]) {
      expect(resolveBannerNavigation({ redirect_url })).toEqual({
        path: '/consult/general-consultation',
        external: false,
      });
    }
    expect(classifySpaPath('/consult/general-consultation').kind).toBe('spa');
    expect(classifySpaPath('/consult/general').kind).toBe('spa');
  });
});
