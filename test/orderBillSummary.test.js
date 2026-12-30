import { describe, expect, it } from 'vitest';
import { buildOrderBillRows, readOrderSummary } from '../src/documents/orderSummary';
import { buildOrderInvoiceDocument } from '../src/documents/orderInvoice';
import { buildPaymentRows } from '../src/utils/orderDetailUtils';

// Same shape as OrderReadSerializer and build_persisted_order_amount_breakup().
export function makeOrder({
  items = 299,
  discount = 150,
  platform = 41,
  gst = 0,
  delivery = 40,
  cod = 0,
  coupon = '',
  other = 0,
} = {}) {
  const total = Math.round((items - discount + platform + gst + delivery + cod + other) * 100) / 100;
  const line = (key, label, amount, effect = 'add') => ({ key, label, effect, amount });
  const lines = [line('items_subtotal', 'Items subtotal', items)];
  if (discount > 0) lines.push(line('coupon_discount', 'Coupon discount', discount, 'subtract'));
  lines.push(
    line('platform_fee', 'Platform fee', platform),
    line('product_gst', 'Product GST', gst),
    line('delivery_charges', 'Delivery charges', delivery),
  );
  if (cod > 0) lines.push(line('cod_charges', 'COD charges', cod));
  return {
    id: 'sample-order',
    order_code: 'ORD-1-20261229-000003',
    invoice_code: 'INV-SAMPLE-003',
    payment_type: cod > 0 ? 'cod' : 'prepaid',
    payment_method: cod > 0 ? 'cash' : 'netbanking',
    order_status: 'delivered',
    total_amount: String(total.toFixed(2)),
    total_discount: String(discount.toFixed(2)),
    coupon_code: coupon || null,
    shipping_charges: String(delivery.toFixed(2)),
    delivery_charges: delivery,
    cod_charges: String(cod.toFixed(2)),
    created_at: '2026-12-29T09:35:00Z',
    customer_name: 'Sample Customer',
    delivery_address: { address_line_1: 'Sample address', city: 'Gurugram', state: 'Haryana', zipcode: '122001' },
    items: [
      {
        id: 'sample-item',
        quantity: 1,
        selling_price: String(items.toFixed(2)),
        total_price: String(items.toFixed(2)),
        discount: String(discount.toFixed(2)),
        shipping_charges: '0.00',
        gift_wrap: false,
        variant: { variant_title: 'Amrutam Amla Aloe Vera Juice - 500 ml' },
      },
    ],
    amount_breakup: {
      currency: 'INR',
      items_total: items,
      subtotal: items - discount,
      discount,
      delivery_charges: delivery,
      cod_charges: cod,
      tax_amount: gst,
      gst_amount: gst,
      platform_fee: platform,
      other_charges: other,
      additional_charges: other,
      total_amount: total,
      lines,
    },
  };
}

const format = (value) => '₹' + Number(value);
const bill = (order) =>
  buildOrderBillRows(order, buildPaymentRows(order), format).map(({ label, value }) => [label, value]);
const invoice = (order) => buildOrderInvoiceDocument(order);
const charges = (doc) => doc.lineItems.slice(1).map((row) => [row.description, row.total]);
const numeric = (value) => {
  if (value === 'Free' || value === '' || value == null) return 0;
  return Number(String(value).replace(/[^0-9.-]/g, ''));
};
const invoiceSum = (doc) => {
  const tax = (doc.taxBreakdown || []).reduce((sum, row) => sum + numeric(row.amount), 0);
  return Math.round((numeric(doc.totals.find((row) => row.label === 'Amount').value) + tax) * 100) / 100;
};

describe('order bill summary and invoice fees', () => {
  it('shows the platform fee from amount_breakup for the 299 / 150 / 40 / 230 order', () => {
    const order = makeOrder();
    expect(bill(order)).toEqual([
      ['Items subtotal', '₹299'],
      ['Coupon discount', '- ₹150'],
      ['Platform fee', '₹41'],
      ['Delivery charges', '₹40'],
    ]);
    const doc = invoice(order);
    expect(charges(doc)).toEqual([
      ['Coupon discount', '-150.00'],
      ['Platform fee', '41.00'],
      ['Delivery charges', '40.00'],
    ]);
    expect(doc.grandTotal).toBe('230.00');
    expect(invoiceSum(doc)).toBe(230);
  });

  it('omits a zero platform fee and shows free delivery', () => {
    const order = makeOrder({ items: 299, discount: 0, platform: 0, delivery: 0 });
    expect(bill(order)).toEqual([
      ['Items subtotal', '₹299'],
      ['Delivery charges', 'Free'],
    ]);
    const doc = invoice(order);
    expect(charges(doc)).toEqual([['Delivery charges', 'Free']]);
    expect(doc.grandTotal).toBe('299.00');
    expect(invoiceSum(doc)).toBe(299);
  });

  it('shows tax, COD and other charges once each', () => {
    const order = makeOrder({
      items: 500,
      discount: 50,
      platform: 12.5,
      gst: 22.5,
      delivery: 40,
      cod: 30,
      other: 5,
      coupon: 'SAVE50',
    });
    expect(bill(order)).toEqual([
      ['Items subtotal', '₹500'],
      ['Coupon discount (SAVE50)', '- ₹50'],
      ['Platform fee', '₹12.5'],
      ['Delivery charges', '₹40'],
      ['COD charges', '₹30'],
      ['Other charges', '₹5'],
      ['Product GST', '₹22.5'],
    ]);
    const doc = invoice(order);
    expect(charges(doc)).toEqual([
      ['Coupon discount (SAVE50)', '-50.00'],
      ['Platform fee', '12.50'],
      ['Delivery charges', '40.00'],
      ['COD charges', '30.00'],
      ['Other charges', '5.00'],
    ]);
    expect(doc.taxBreakdown.map((row) => row.amount)).toEqual(['22.50']);
    expect(doc.grandTotal).toBe('560.00');
    expect(invoiceSum(doc)).toBe(560);
  });

  it('reads scalar breakup fields when the lines are absent', () => {
    const order = makeOrder({ cod: 20 });
    delete order.amount_breakup.lines;
    expect(bill(order).map(([label]) => label)).toEqual([
      'Items total',
      'Discount',
      'Delivery charges',
      'COD charges',
      'Platform fee',
    ]);
    expect(bill(order)).toEqual(expect.arrayContaining([['Platform fee', '₹41'], ['Discount', '- ₹150']]));
    expect(invoiceSum(invoice(order))).toBe(250);
  });

  it('does not call an older order’s unknown remainder a platform fee', () => {
    const order = makeOrder();
    delete order.amount_breakup;
    expect(readOrderSummary(order)).toBeNull();
    expect(bill(order)).toEqual([
      ['Items total', '₹299'],
      ['Discount', '- ₹150'],
      ['Delivery', '₹40'],
      ['Adjustment', '₹41'],
    ]);
    const doc = invoice(order);
    expect(doc.lineItems.some((row) => row.description === 'Platform fee')).toBe(false);
    expect(doc.grandTotal).toBe('230.00');
    expect(invoiceSum(doc)).toBe(230);
  });

  it('uses an explicit top-level platform fee on an older order', () => {
    const order = makeOrder({ cod: 10 });
    delete order.amount_breakup;
    order.platform_fee = '41.00';
    expect(bill(order)).toEqual([
      ['Items total', '₹299'],
      ['Discount', '- ₹150'],
      ['Platform fee', '₹41'],
      ['Delivery', '₹40'],
      ['COD charges', '₹10'],
    ]);
    expect(charges(invoice(order))).toEqual([
      ['Discount', '-150.00'],
      ['Shipping', '40.00'],
      ['COD charges', '10.00'],
      ['Platform fee', '41.00'],
    ]);
  });
});
