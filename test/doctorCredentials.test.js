import { describe, expect, it } from 'vitest';
import {
  doctorCollege,
  doctorExperience,
  doctorExperienceYears,
  doctorQualification,
  doctorRegistrationCouncil,
  doctorRegistrationNumber,
  resolveDoctorPracticeAreas,
} from '../src/consult/doctors';

describe('doctor profile credentials', () => {
  it('reads qualification, registration, council and college from the profile payload', () => {
    const doctor = {
      qualification: 'MD Ayurveda',
      designation: 'Physician',
      registration_number: 'DMC/2005/123456',
      registration_council: 'Delhi Medical Council',
      college: 'All India Institute of Ayurveda',
    };
    expect(doctorQualification(doctor)).toBe('MD Ayurveda');
    expect(doctorRegistrationNumber(doctor)).toBe('DMC/2005/123456');
    expect(doctorRegistrationCouncil(doctor)).toBe('Delhi Medical Council');
    expect(doctorCollege(doctor)).toBe('All India Institute of Ayurveda');
  });

  it('falls back to ayurvedic_council_id when registration_number is empty', () => {
    expect(doctorRegistrationNumber({ ayurvedic_council_id: 'AyurID1234' })).toBe('AyurID1234');
  });

  it('reads years of experience from the documented practice fields', () => {
    expect(doctorExperienceYears({ experience_years: 16 })).toBe(16);
    expect(doctorExperienceYears({ years_of_practice: 12.5 })).toBe(12.5);
    expect(doctorExperienceYears({ ayurveda_practice_years: 9 })).toBe(9);
    expect(doctorExperience({ experience_years: 16, years_of_practice: 4 })).toBe('16+ yrs exp');
  });

  it('unions specializations and therapies as practice areas', () => {
    expect(
      resolveDoctorPracticeAreas({
        specializations: [{ name: 'Kayachikitsa' }],
        specialized_therapies: ['Panchakarma'],
        health_diseases: [{ name: 'Insomnia' }],
      }),
    ).toEqual(['Kayachikitsa', 'Panchakarma']);
  });

});
