import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map();
vi.mock('../src/common/utils', () => ({
  Utils: {
    getData: async (k) => (store.has(k) ? store.get(k) : null),
    storeData: async (k, v) => void store.set(k, v),
    clearAllData: async () => store.clear(),
  },
}));
vi.mock('../src/config/key', () => ({ BaseUrl: { base_url: 'https://api.test/' } }));

const { apiClient, clearApiCache } = await import('../src/services/apiClient.js');

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const authFailed = (status = 401) =>
  json({ success: false, error: { code: 'authentication_failed' }, message: 'nope' }, status);

let assign;
beforeEach(() => {
  store.clear();
  clearApiCache();
  assign = vi.fn();
  const mem = new Map();
  vi.stubGlobal('window', { location: { pathname: '/products', search: '', assign } });
  vi.stubGlobal('sessionStorage', {
    setItem: (k, v) => mem.set(k, v),
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    removeItem: (k) => mem.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('apiClient authentication_failed for logged-out visitors', () => {
  it('401 authentication_failed without a session: no redirect, no logout flag', async () => {
    const fn = vi.fn(async () => authFailed(401));
    vi.stubGlobal('fetch', fn);
    const res = await apiClient('customers/products/');
    expect(res.success).toBe(false);
    expect(res.status).toBe(401);
    expect(res.logout).toBeUndefined();
    expect(assign).not.toHaveBeenCalled();
  });

  it('authentication_failed body on a 200/403 without a session: no redirect', async () => {
    const fn = vi.fn(async () => authFailed(403));
    vi.stubGlobal('fetch', fn);
    const res = await apiClient('yoga/sessions/', { method: 'GET' }, false);
    expect(res.success).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it('no Authorization header is sent when there is no token', async () => {
    const fn = vi.fn(async () => json({ data: [] }));
    vi.stubGlobal('fetch', fn);
    await apiClient('yoga/sessions/');
    const headers = fn.mock.calls[0][1].headers;
    expect(headers.Authorization).toBeUndefined();
  });

  it('signed-in user with authentication_failed still logs out and goes to login', async () => {
    store.set('_TOKEN', 'token-user-a');
    const fn = vi.fn(async () => authFailed(401));
    vi.stubGlobal('fetch', fn);
    const res = await apiClient('cart/');
    expect(res.logout).toBe(true);
    expect(assign).toHaveBeenCalledWith('/login');
    expect(store.has('_TOKEN')).toBe(false);
  });
});