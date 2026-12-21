import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  buildCashfreeReturnUrl,
  isCashfreePaymentVerified,
  isCashfreeVerifyPending,
} from '../src/payment/cashfree';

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
});
