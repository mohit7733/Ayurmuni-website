/**
 * Pending action across login.
 *
 * When a logged-out visitor tries an account action (add to cart, buy now, play a yoga video,
 * continue a booking), the action is remembered in sessionStorage together with the page it
 * belongs to. The existing return path (authReturn) brings the user back to that page after
 * login / OTP / access-mode; the page then takes the pending action once and resumes it.
 *
 * Only the page that recorded the action (same pathname) may take it, and records expire, so a
 * stale action never fires on an unrelated visit.
 */

import { currentLocationPath } from './authReturn';

const PENDING_ACTION_KEY = 'ayurmuni_pending_action';
export const PENDING_ACTION_TTL_MS = 30 * 60 * 1000;

export const PENDING_ACTION = {
  ADD_TO_CART: 'add_to_cart',
  BUY_NOW: 'buy_now',
  PLAY_YOGA: 'play_yoga',
  BOOK_SLOT: 'book_slot',
};

const storage = () => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};

export const pathnameOf = (path) => String(path || '').split(/[?#]/)[0] || '/';

/** Save the action the visitor wanted to perform before being sent to login. */
export function rememberPendingAction(action) {
  if (!action || typeof action !== 'object' || !action.type) return null;
  const record = {
    ...action,
    type: String(action.type),
    path: pathnameOf(action.path || currentLocationPath()),
    createdAt: Date.now(),
  };
  try {
    storage()?.setItem(PENDING_ACTION_KEY, JSON.stringify(record));
  } catch {
    // private mode / quota: the user simply lands back on the page without a resume
  }
  return record;
}

/** Read without clearing. Expired or malformed records are dropped. */
export function peekPendingAction() {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(PENDING_ACTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.type) {
      store.removeItem(PENDING_ACTION_KEY);
      return null;
    }
    if (!parsed.createdAt || Date.now() - Number(parsed.createdAt) > PENDING_ACTION_TTL_MS) {
      store.removeItem(PENDING_ACTION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const matches = (record, matcher) => {
  if (!matcher) return true;
  if (typeof matcher === 'string') return record.type === matcher;
  if (Array.isArray(matcher)) return matcher.includes(record.type);
  if (typeof matcher === 'function') return Boolean(matcher(record));
  return false;
};

/**
 * Take (read + clear) the pending action when it belongs to `pathname` and matches `matcher`
 * (a type, a list of types or a predicate). Returns null otherwise and leaves it stored.
 */
export function takePendingAction({ pathname = currentLocationPath(), matcher } = {}) {
  const record = peekPendingAction();
  if (!record) return null;
  if (pathnameOf(record.path) !== pathnameOf(pathname)) return null;
  if (!matches(record, matcher)) return null;
  try {
    storage()?.removeItem(PENDING_ACTION_KEY);
  } catch {
    // ignore
  }
  return record;
}

export function clearPendingAction() {
  try {
    storage()?.removeItem(PENDING_ACTION_KEY);
  } catch {
    // ignore
  }
}