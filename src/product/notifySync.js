/**
 * Shared back-in-stock "Notify Me" state across product cards and detail views.
 * Mirrors wishlistSync.js so toggling Notify Me on one card updates every copy.
 */
import { useEffect, useState } from 'react';
import { subscribeApiSession } from '../services/apiClient';
import { toggleStockNotify } from '../services/productService';
import { resolveVariantId } from './wishlistSync';

const notifyCache = new Map();
const listeners = new Set();

export const readNotifyFlag = (value) => {
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0' || value == null) return false;
  const s = String(value).trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === 'on') return true;
  if (s === 'false' || s === 'no' || s === 'off' || s === '') return false;
  return Boolean(value);
};

const itemFlag = (item) =>
  readNotifyFlag(item?.is_notified ?? item?.is_notify_me_requested ?? item?.notify_me_requested);

export const isItemNotified = (item) => {
  const id = resolveVariantId(item);
  if (id && notifyCache.has(id)) return notifyCache.get(id);
  return itemFlag(item);
};

const emit = (variantId, isNotified) => {
  listeners.forEach((listener) => listener({ variantId, isNotified }));
};

export const subscribeNotify = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export async function toggleNotifyItem(item) {
  const variantId = resolveVariantId(item);
  if (!variantId) {
    return { ok: false, notified: false, message: 'Unable to request restock notification' };
  }
  const current = isItemNotified(item);
  const next = !current;
  notifyCache.set(variantId, next);
  emit(variantId, next);
  try {
    const response = await toggleStockNotify(variantId);
    if (response?.success === false) {
      throw new Error(response?.message || 'Unable to update restock notification');
    }
    const action = String(response?.data?.action || '').trim().toLowerCase();
    const resolved =
      action === 'requested' ? true : action === 'cancelled' || action === 'canceled' ? false : next;
    notifyCache.set(variantId, resolved);
    if (resolved !== next) emit(variantId, resolved);
    return {
      ok: true,
      notified: resolved,
      message:
        response?.message ||
        (resolved
          ? 'You will be notified when this item is back in stock.'
          : 'Notify Me request cancelled.'),
    };
  } catch (err) {
    notifyCache.set(variantId, current);
    emit(variantId, current);
    return {
      ok: false,
      notified: current,
      message: err?.message || 'Unable to update restock notification',
    };
  }
}

subscribeApiSession(() => {
  notifyCache.clear();
});

export function useNotifyFlag(item) {
  const id = resolveVariantId(item);
  const [flag, setFlag] = useState(() => isItemNotified(item));
  const propFlag = itemFlag(item);
  useEffect(() => {
    setFlag(isItemNotified(item));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, propFlag]);
  useEffect(
    () =>
      subscribeNotify((payload) => {
        if (payload.variantId === id) setFlag(payload.isNotified);
      }),
    [id],
  );
  return flag;
}