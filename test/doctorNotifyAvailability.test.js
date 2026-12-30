import { describe, expect, it } from 'vitest';
import { doctorKnownUnavailable } from '../src/consult/doctors';

describe('doctorKnownUnavailable', () => {
  it('is true only when availability is present and no slot is open', () => {
    expect(doctorKnownUnavailable({ has_availability: false, available_slots_count: 0, earliest_available_date: null })).toBe(true);
    expect(doctorKnownUnavailable({ has_availability: true })).toBe(false);
    expect(doctorKnownUnavailable({ has_availability: false, available_slots_count: 2 })).toBe(false);
    expect(doctorKnownUnavailable({ has_availability: false, earliest_available_date: '2027-01-04' })).toBe(false);
  });

  it('does not treat missing availability as unavailable', () => {
    expect(doctorKnownUnavailable({ id: 'x', first_name: 'Kiran' })).toBe(false);
    expect(doctorKnownUnavailable({ has_availability: null, available_slots_count: null })).toBe(false);
    expect(doctorKnownUnavailable(null)).toBe(false);
  });
});
