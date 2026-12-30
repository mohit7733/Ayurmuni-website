import { useState } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { requireAuth } from '../services/guestAuth';
import { showSuccessToast } from '../config/key';
import { toggleDoctorNotifyItem, useDoctorNotifyFlag } from '../consult/doctorNotifySync';

/**
 * "Notify me" for a doctor who is known to be unavailable.
 * Toggles the patient's pending notify request (same endpoint as the app).
 * Sits above the whole-card stretched link so the card still opens the profile.
 */
export default function DoctorNotifyButton({ doctor, doctorId, className = '', iconSize = 13 }) {
  const target = doctor || doctorId;
  const notified = useDoctorNotifyFlag(target);
  const [busy, setBusy] = useState(false);

  const onClick = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    if (!(await requireAuth('Please login to get notified when this doctor is available'))) return;
    setBusy(true);
    try {
      const result = await toggleDoctorNotifyItem(target);
      showSuccessToast(result.message, result.ok ? 'success' : 'error');
    } finally {
      setBusy(false);
    }
  };

  const Icon = notified ? BellRing : Bell;
  return (
    <button
      type="button"
      className={`${className} am-doc-notify${notified ? ' is-notified' : ''}`.trim()}
      onClick={onClick}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-pressed={notified}
      aria-label={notified ? 'Notified. Tap to cancel the notify request' : 'Notify me when this doctor is available'}
    >
      <Icon size={iconSize} aria-hidden />
      {busy ? 'Saving…' : notified ? 'Notified' : 'Notify me'}
    </button>
  );
}
