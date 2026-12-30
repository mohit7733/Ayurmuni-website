import { describe, expect, it, vi } from 'vitest';
import { buildCashfreeVerifyPayload } from '../src/payment/cashfree';
import { activeCustomerGateways } from '../src/payment/gateways';
import { cartItemsLeftOutForStock, placePrepaidOrderWithRetry } from '../src/payment/orderRetry';
import { extractRazorpayCheckout } from '../src/payment/razorpay';

const lines = [
  { cart_item_id: 'a', name: 'Ashwagandha Capsules', price: 100, quantity: 1 },
  { cart_item_id: 'b', name: 'Triphala Churna', price: 50, quantity: 2 },
];

describe('payment parity with the app', () => {
  it('reads active gateways from the customer gateway list', () => {
    expect(activeCustomerGateways([
      { name: 'Razorpay', status: 'active' },
      { name: 'ICICI', status: 'active' },
    ])).toEqual(['razorpay']);
    expect(activeCustomerGateways([
      { name: 'Cashfree', status: 'maintenance' },
      { name: 'Razorpay', status: 'active' },
    ])).toEqual(['razorpay']);
    expect(activeCustomerGateways([])).toBeNull();
  });

  it('reads the Razorpay order from the place-order response', () => {
    const checkout = extractRazorpayCheckout({
      success: true,
      data: {
        order: { id: 'uuid', payment_id: null, gateway_order_id: null },
        payment_id: 'pay-row',
        gateway_order_id: 'order_R1',
        razorpay_key: 'rzp_test',
        amount: '118.00',
      },
    });
    expect(checkout.orderId).toBe('order_R1');
    expect(checkout.key).toBe('rzp_test');
    expect(checkout.payment.payment_id).toBe('pay-row');
  });

  it('sends only a numeric Cashfree payment id on verify', () => {
    const checkout = { paymentId: 'row', orderId: 'cf_1' };
    expect(buildCashfreeVerifyPayload(checkout, { rawMessage: { order_id: 'other', transaction_id: 'txn-1' } })).toEqual({
      payment_id: 'row', gateway_order_id: 'cf_1', payment_gateway: 'cashfree',
    });
    expect(buildCashfreeVerifyPayload(checkout, { rawMessage: { cf_payment_id: 123456789 } })).toMatchObject({
      gateway_order_id: 'cf_1', gateway_payment_id: '123456789', gateway_signature: '123456789',
    });
  });

  it('finds rejected cart lines by index or name', () => {
    expect(cartItemsLeftOutForStock({ data: { errors: { cart_item_ids: { 1: ['bad'] } } } }, lines)).toEqual(['b']);
    expect(cartItemsLeftOutForStock(
      { message: "Insufficient stock for 'Ashwagandha Capsules'. Only 0 item(s) available." },
      lines,
    )).toEqual(['a']);
  });

  it('retries without unavailable lines and a rejected coupon', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce({ success: false, errors: { cart_item_ids: { 0: ['bad'] } } })
      .mockResolvedValueOnce({ success: false, message: 'Coupon expired' })
      .mockResolvedValueOnce({ success: true });
    const onCouponRejected = vi.fn();
    const out = await placePrepaidOrderWithRetry({ send, items: lines, amount: 200, couponCode: 'SAVE', onCouponRejected });
    expect(out.result.success).toBe(true);
    expect(out.items).toEqual([lines[1]]);
    expect(send.mock.calls[2][0]).toEqual({ items: [lines[1]], amount: 100, couponCode: '' });
    expect(onCouponRejected).toHaveBeenCalledOnce();
  });
});
