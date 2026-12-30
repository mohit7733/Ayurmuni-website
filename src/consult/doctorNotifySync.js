/**
 * Shared doctor "Notify me" state for unavailable doctors.
 * Mirrors product/notifySync.js: a module cache + listeners keep every card,
 * and the profile, in sync after any toggle. POST favorites/doctor-notify-me/
 * toggles the request and answers with data.action = requested | cancelled.
 */
import { useEffect, useState } from 'react';
import { subscribeApiSession } from '../services/apiClient';
import { toggleDoctorNotify } from '../services/consultService';
import { getDoctorId } from './doctors';

const notifyCache = new Map();
const listeners = new Set();

const readFlag = (value) => {
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0' || value == null) return false;
  const s = String(value).trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === 'on';
};

/** Pending "Notify me" request flag from a doctor payload (is_notify / is_notified). */
const itemFlag = (item) => {
  if (!item || typeof item !== 'object') return false;
  const raw =
    item.is_notify ??
    item.is_notified ??
    item.doctor?.is_notify ??
    item.doctor?.is_notified;
  return readFlag(raw);
};

export const resolveDoctorNotifyId = (itemOrId) => {
  if (itemOrId == null) return '';
  if (typeof itemOrId === 'string' || typeof itemOrId === 'number') {
    return String(itemOrId).trim();
  }
  return getDoctorId(itemOrId);
};

export const isDoctorNotified = (itemOrId) => {
  const id = resolveDoctorNotifyId(itemOrId);
  if (id && notifyCache.has(id)) return notifyCache.get(id);
  if (itemOrId && typeof itemOrId === 'object') return itemFlag(itemOrId);
  return false;
};

const subscribeDoctorNotify = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const emit = (doctorId, notified) => {
  listeners.forEach((listener) => listener({ doctorId, notified }));
};

export async function toggleDoctorNotifyItem(itemOrId) {
  const doctorId = resolveDoctorNotifyId(itemOrId);
  if (!doctorId) {
    return { ok: false, notified: false, message: 'Unable to update notify request' };
  }
  const current = isDoctorNotified(itemOrId);
  const next = !current;
  notifyCache.set(doctorId, next);
  emit(doctorId, next);
  try {
    const response = await toggleDoctorNotify(doctorId);
    if (!response || response.success === false) {
      throw new Error(response?.message || 'Unable to update notify request');
    }
    const action = String(response?.data?.action || '').trim().toLowerCase();
    const resolved =
      action === 'requested' ? true : action === 'cancelled' || action === 'canceled' ? false : next;
    notifyCache.set(doctorId, resolved);
    if (resolved !== next) emit(doctorId, resolved);
    return {
      ok: true,
      notified: resolved,
      message:
        response?.message ||
        (resolved
          ? 'You will be notified when this doctor is available.'
          : 'Doctor Notify Me request cancelled.'),
    };
  } catch (err) {
    notifyCache.set(doctorId, current);
    emit(doctorId, current);
    return {
      ok: false,
      notified: current,
      message: err?.message || 'Unable to update notify request',
    };
  }
}

subscribeApiSession(() => {
  notifyCache.clear();
});

export function useDoctorNotifyFlag(itemOrId) {
  const id = resolveDoctorNotifyId(itemOrId);
  const propFlag = itemOrId && typeof itemOrId === 'object' ? itemFlag(itemOrId) : false;
  const [flag, setFlag] = useState(() => isDoctorNotified(itemOrId));
  useEffect(() => {
    setFlag(isDoctorNotified(itemOrId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, propFlag]);
  useEffect(
    () =>
      subscribeDoctorNotify((payload) => {
        if (payload.doctorId === id) setFlag(payload.notified);
      }),
    [id],
  );
  return flag;
}
