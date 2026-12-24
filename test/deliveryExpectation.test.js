import { describe, expect, it } from 'vitest';
import {
  parseDeliveryExpectation,
  productDeliveryMessage,
  readDeliveryExpectationRaw,
} from '../src/product/deliveryExpectation';

describe('delivery expectation', () => {
  it('reads API delivery_expection from the product payload', () => {
    const raw = readDeliveryExpectationRaw({
      delivery_expection:
        'Your order will be delivered in 48 hours between appropriate delivery slots. Delivery in 48 hours in NCR & nearby cities.',
    });
    expect(raw).toContain('48 hours');
  });

  it('splits lead and emphasis lines from CMS copy', () => {
    const parsed = parseDeliveryExpectation(
      'Your order will be delivered in 24 hours between appropriate delivery slots. Delivery in 24 hours in NCR & nearby cities.',
    );
    expect(parsed.lead).toMatch(/24 hours between appropriate delivery slots\./);
    expect(parsed.strong).toMatch(/Delivery in 24 hours in NCR/);
  });

  it('falls back to static copy when the API omits delivery text', () => {
    const msg = productDeliveryMessage(null);
    expect(msg.lead).toMatch(/delivered in/);
    expect(msg.strong).toMatch(/NCR/);
  });
});