import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  buildCashfreeReturnUrl,
  isCashfreePaymentVerified,
  isCashfreeVerifyPending,
  verifyCashfreeUntilSettled,
} from '../src/payment/cashfree';
import { CASHFREE_RETURN_MESSAGE, relayEmbeddedPaymentReturn } from '../src/payment/cashfreeReturnRelay';

describe('Cashfree return / verify helpers', () => {
  const previousWindow = globalThis.window;

  afterEach(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  it('omits returnUrl on localhost (Cashfree rejects it)', () => {
    globalThis.window = { location: { hostname: 'localhost', origin: 'http://localhost:5173' } };
    expect(buildCashfreeReturnUrl()).toBe('');
  });

  it('builds /payment/return on deployed hosts', () => {
    globalThis.window = {
      location: {
        hostname: 'ayurmuni-website-orcin.vercel.app',
        origin: 'https://ayurmuni-website-orcin.vercel.app',
      },
    };
    expect(buildCashfreeReturnUrl()).toBe(
      'https://ayurmuni-website-orcin.vercel.app/payment/return',
    );
  });

  it('treats paid verify as verified, not pending', () => {
    const paid = { success: true, data: { payment_status: 'PAID' } };
    expect(isCashfreePaymentVerified(paid)).toBe(true);
    expect(isCashfreeVerifyPending(paid)).toBe(false);
  });

  it('keeps pending verify as pending (not a hard failure)', () => {
    const pending = { success: false, message: 'Payment is still pending' };
    expect(isCashfreePaymentVerified(pending)).toBe(false);
    expect(isCashfreeVerifyPending(pending)).toBe(true);
  });

  it('stops retrying a pending payment after 4 attempts', async () => {
    let calls = 0;
    await verifyCashfreeUntilSettled(
      async () => {
        calls += 1;
        return { success: true, message: 'Payment pending confirmation.', data: { status: 'pending' } };
      },
      {},
      { waitMs: 0 },
    );
    expect(calls).toBe(4);
  });

  it('relays a return loaded inside the checkout modal to the checkout page', () => {
    const sent = [];
    const origin = 'https://example.com';
    const host = {
      location: { origin },
      document: { getElementById: (id) => (id === 'cashfree-modal-container' ? {} : null) },
      postMessage: (data, target) => sent.push({ data, target }),
    };
    globalThis.window = { location: { origin, pathname: '/payment/return', search: '?order_id=c1' }, top: host };
    expect(relayEmbeddedPaymentReturn()).toBe(true);
    expect(sent).toEqual([{ data: { type: CASHFREE_RETURN_MESSAGE, search: '?order_id=c1' }, target: origin }]);

    const top = { location: { origin, pathname: '/payment/return', search: '' } };
    top.top = top;
    globalThis.window = top;
    expect(relayEmbeddedPaymentReturn()).toBe(false);
  });
});
