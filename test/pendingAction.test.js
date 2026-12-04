import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map();
const sessionStorageMock = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => void mem.set(k, String(v)),
  removeItem: (k) => void mem.delete(k),
};
vi.stubGlobal('sessionStorage', sessionStorageMock);
vi.stubGlobal('window', { location: { pathname: '/products/v1', search: '' } });

const {
  PENDING_ACTION,
  PENDING_ACTION_TTL_MS,
  clearPendingAction,
  peekPendingAction,
  rememberPendingAction,
  takePendingAction,
} = await import('../src/services/pendingAction.js');
const { sanitizeReturnPath } = await import('../src/services/authReturn.js');

beforeEach(() => mem.clear());

describe('pending action across login', () => {
  it('stores the action with the page it belongs to (path only)', () => {
    rememberPendingAction({ type: PENDING_ACTION.ADD_TO_CART, variantId: 'v1', path: '/products/v1?x=1' });
    const pending = peekPendingAction();
    expect(pending.type).toBe('add_to_cart');
    expect(pending.variantId).toBe('v1');
    expect(pending.path).toBe('/products/v1');
  });

  it('uses the current page when no path is given', () => {
    rememberPendingAction({ type: PENDING_ACTION.PLAY_YOGA, sessionId: 's1' });
    expect(peekPendingAction().path).toBe('/products/v1');
  });

  it('is taken once, only on the same page and only for a matching type', () => {
    rememberPendingAction({ type: PENDING_ACTION.BUY_NOW, variantId: 'v1', path: '/products/v1' });
    expect(takePendingAction({ pathname: '/products/v2', matcher: PENDING_ACTION.BUY_NOW })).toBeNull();
    expect(takePendingAction({ pathname: '/products/v1', matcher: PENDING_ACTION.PLAY_YOGA })).toBeNull();
    expect(peekPendingAction()).not.toBeNull();
    const taken = takePendingAction({
      pathname: '/products/v1?ref=home',
      matcher: [PENDING_ACTION.ADD_TO_CART, PENDING_ACTION.BUY_NOW],
    });
    expect(taken.variantId).toBe('v1');
    expect(takePendingAction({ pathname: '/products/v1' })).toBeNull();
  });

  it('supports a predicate matcher (variant match)', () => {
    rememberPendingAction({ type: PENDING_ACTION.ADD_TO_CART, variantId: 'v9', path: '/medicines' });
    expect(
      takePendingAction({ pathname: '/medicines', matcher: (r) => String(r.variantId) === 'v1' }),
    ).toBeNull();
    expect(
      takePendingAction({ pathname: '/medicines', matcher: (r) => String(r.variantId) === 'v9' }),
    ).not.toBeNull();
  });

  it('drops expired and malformed records', () => {
    mem.set(
      'ayurmuni_pending_action',
      JSON.stringify({ type: 'add_to_cart', path: '/products/v1', createdAt: Date.now() - PENDING_ACTION_TTL_MS - 1 }),
    );
    expect(peekPendingAction()).toBeNull();
    mem.set('ayurmuni_pending_action', '{bad json');
    expect(peekPendingAction()).toBeNull();
    rememberPendingAction({ variantId: 'no-type' });
    expect(peekPendingAction()).toBeNull();
  });

  it('clearPendingAction removes it', () => {
    rememberPendingAction({ type: PENDING_ACTION.BOOK_SLOT, path: '/consult/doctors/d1/slots' });
    clearPendingAction();
    expect(peekPendingAction()).toBeNull();
  });
});

describe('return path after login', () => {
  it('keeps public pages with their query, blocks auth pages', () => {
    expect(sanitizeReturnPath('/consult/doctors/d1/pay')).toBe('/consult/doctors/d1/pay');
    expect(sanitizeReturnPath('/yoga/s1')).toBe('/yoga/s1');
    expect(sanitizeReturnPath('/products?category=x')).toBe('/products?category=x');
    expect(sanitizeReturnPath('/login')).toBe('');
    expect(sanitizeReturnPath('//evil.example')).toBe('');
  });
});