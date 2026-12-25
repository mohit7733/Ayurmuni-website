import { describe, expect, it } from 'vitest';
import {
  formatStatusLabel,
  matchesAppointmentScope,
  statusFiltersForScope,
} from '../src/pages/Appointments.jsx';

describe('appointment upcoming and past filters', () => {
  it('keeps confirmed, reschedule, and cancellation-requested visits in upcoming', () => {
    expect(matchesAppointmentScope('confirmed', 'upcoming')).toBe(true);
    expect(matchesAppointmentScope('reschedule', 'upcoming')).toBe(true);
    expect(matchesAppointmentScope('rescheduled', 'upcoming')).toBe(true);
    expect(matchesAppointmentScope('cancellation_requested', 'upcoming')).toBe(true);
    ['pending', 'completed', 'cancelled', 'missed', 'expired'].forEach((status) => {
      expect(matchesAppointmentScope(status, 'upcoming')).toBe(false);
    });
  });

  it('drops confirmed, reschedule, and cancellation-requested from past and keeps the other statuses', () => {
    expect(matchesAppointmentScope('confirmed', 'past')).toBe(false);
    expect(matchesAppointmentScope('reschedule', 'past')).toBe(false);
    expect(matchesAppointmentScope('rescheduled', 'past')).toBe(false);
    expect(matchesAppointmentScope('cancellation_requested', 'past')).toBe(false);
    ['pending', 'completed', 'cancelled', 'missed', 'expired'].forEach((status) => {
      expect(matchesAppointmentScope(status, 'past')).toBe(true);
    });
  });

  it('shows cancellation requested instead of confirmed on the visit card', () => {
    expect(formatStatusLabel('cancellation_requested')).toBe('Cancellation requested');
    expect(formatStatusLabel('confirmed')).toBe('Confirmed');
  });

  it('limits the status chips to the statuses that tab can show', () => {
    expect(statusFiltersForScope('upcoming').map((item) => item.key)).toEqual([
      'confirmed',
      'reschedule',
    ]);
    expect(statusFiltersForScope('upcoming').map((item) => item.label)).toEqual([
      'Confirmed',
      'Rescheduled',
    ]);
    expect(statusFiltersForScope('past').map((item) => item.key)).toEqual([
      'completed',
      'cancelled',
      'missed',
    ]);
    expect(statusFiltersForScope('all').map((item) => item.key)).toEqual([
      'confirmed',
      'reschedule',
      'completed',
      'cancelled',
      'missed',
    ]);
    expect(statusFiltersForScope('today').map((item) => item.key)).toContain('pending');
  });
});
