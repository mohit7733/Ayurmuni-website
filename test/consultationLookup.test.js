import { describe, expect, it } from 'vitest';
import { buildConsultationLookupQuery } from '../src/services/consultService.js';

describe('buildConsultationLookupQuery', () => {
  it('always includes appointment_id for a shared prescription link', () => {
    const id = '2ec26f4d-b209-4c14-ad9d-cb1ffabb12b7';
    const query = buildConsultationLookupQuery({
      appointment_id: id,
      consultation_id: id,
    });
    const params = new URLSearchParams(query);
    expect(params.get('appointment_id')).toBe(id);
    expect(params.get('consultation_id')).toBe(id);
  });

  it('keeps a separate appointment id when the path id is the consultation', () => {
    const query = buildConsultationLookupQuery({
      appointment_id: 'appt-1',
      consultation_id: 'consult-9',
    });
    const params = new URLSearchParams(query);
    expect(params.get('appointment_id')).toBe('appt-1');
    expect(params.get('consultation_id')).toBe('consult-9');
  });

  it('uses the consultation id as appointment_id when that is the only id', () => {
    const params = new URLSearchParams(
      buildConsultationLookupQuery({ consultation_id: 'consult-9' }),
    );
    expect(params.get('appointment_id')).toBe('consult-9');
  });
});
