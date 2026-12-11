import { describe, expect, it } from 'vitest';
import { buildDietInvoiceDocument, collectDietBreakup } from '../src/documents/dietInvoice.js';

const quote = {
  diet_plan_id: '17d8bc55-de69-4878-bb6c-827104f2e1fb',
  diet_plan_name: 'Gut-Brain Harmony & Anxiety Calming Diet Plan',
  currency: 'INR',
  fees: {
    gst_amount: '90.00',
    gst_percent: '18.00',
    listed_price: '500.00',
    platform_fee: '0.00',
    platform_fee_percent: '0.00',
    selling_price: '500.00',
    total_payable_amount: '590.00',
  },
  summary: {
    lines: [
      { amount: 500, effect: 'add', key: 'listed_price', label: 'Diet plan price' },
      { amount: 0, effect: 'add', key: 'platform_fee', label: 'Platform fee' },
      { amount: 90, effect: 'add', key: 'gst', label: 'GST' },
    ],
    total_payable_amount: 590,
  },
  total_payable_amount: '590.00',
};

describe('diet invoice breakup', () => {
  it('keeps every server line, including a zero platform fee, and labels GST', () => {
    const { lines, total } = collectDietBreakup(quote);
    expect(lines.map((line) => line.label)).toEqual(['Diet plan price', 'Platform fee', 'GST (18%)']);
    expect(lines.map((line) => line.amount)).toEqual([500, 0, 90]);
    expect(total).toBe(590);
  });

  it('adds discount and GST from fees when the quote has no summary lines', () => {
    const { lines, total } = collectDietBreakup({
      fees: {
        selling_price: '499.00',
        discount_amount: '50.00',
        gst_percent: '18.00',
        gst_amount: '80.82',
        platform_fee: '0.00',
        total_payable_amount: '529.82',
      },
    });
    expect(lines.map((line) => [line.label, line.effect, line.amount])).toEqual([
      ['Diet plan price', 'add', 499],
      ['Discount', 'subtract', 50],
      ['Platform fee', 'add', 0],
      ['GST (18%)', 'add', 80.82],
    ]);
    expect(total).toBe(529.82);
  });

  it('prints the breakup and the paid total on the invoice', () => {
    const doc = buildDietInvoiceDocument({
      quote,
      plan: { id: quote.diet_plan_id, name: quote.diet_plan_name, started_at: '2026-03-01T10:00:00.000Z' },
      profile: { first_name: 'Mohit', last_name: 'Beniwal', phone_number: '9999999999' },
      patients: [],
    });
    expect(doc.documentHeading).toBe('INVOICE');
    expect(doc.variant).toBe('invoice');
    expect(doc.from.title).toBe('Sender:');
    expect(doc.billTo.lines[0]).toBe('Mohit Beniwal');
    expect(doc.lineItems.map((row) => row.description)).toEqual([
      'Gut-Brain Harmony & Anxiety Calming Diet Plan',
    ]);
    expect(doc.lineItems[0].taxableValue).toBe('500.00');
    expect(doc.lineItems[0].total).toBe('500.00');
    expect(doc.lineItems.some((row) => /gst|platform fee/i.test(row.description))).toBe(false);
    expect(doc.totals.map((row) => row.value)).toEqual(['1', '-', '500.00', '500.00']);
    expect(doc.taxBreakdown).toEqual([{ type: 'IGST', rate: '18%', amount: '90.00' }]);
    expect(doc.grandTotal).toBe('590.00');
    expect(doc.sections[0].lines).toEqual(['Diet plan price: 500.00', 'Taxable value: 500.00']);
    expect(doc.rightMeta.find((row) => row.label === 'Payment Status')).toBeUndefined();
    expect(doc.rightMeta.find((row) => row.label === 'Currency')).toEqual({ label: 'Currency', value: 'INR' });
    expect(doc.leftMeta.find((row) => row.label === 'Invoice Code')).toBeUndefined();
  });

  it('reads a diet invoice number nested on the purchase', () => {
    const doc = buildDietInvoiceDocument({
      quote: { data: { ...quote, diet_purchase: { invoice_no: 'INV-19' } } },
      plan: { id: quote.diet_plan_id, name: quote.diet_plan_name },
    });
    expect(doc.leftMeta.find((row) => row.label === 'Invoice Code')).toEqual({
      label: 'Invoice Code',
      value: 'INV-19',
    });
  });

  it('prints the server invoice_code on the invoice', () => {
    const doc = buildDietInvoiceDocument({
      quote: { ...quote, invoice_code: 'DIT-2026-0142' },
      plan: { id: quote.diet_plan_id, name: quote.diet_plan_name },
    });
    expect(doc.leftMeta.find((row) => row.label === 'Invoice Code')).toEqual({
      label: 'Invoice Code',
      value: 'DIT-2026-0142',
    });
  });

  it('prints payment ids the receipt API now sends', () => {
    const doc = buildDietInvoiceDocument({
      quote: {
        ...quote,
        invoice_code: 'DIT-2026-0142',
        payment_status: 'success',
        payment_gateway: 'cashfree',
        gateway_payment_id: 'pay_91',
        gateway_order_id: 'ord_44',
      },
      plan: { id: quote.diet_plan_id, name: quote.diet_plan_name },
    });
    expect(doc.rightMeta).toEqual(
      expect.arrayContaining([
        { label: 'Payment Status', value: 'Success' },
        { label: 'Payment Method', value: 'cashfree' },
        { label: 'Payment ID', value: 'pay_91' },
        { label: 'Order ID', value: 'ord_44' },
      ]),
    );
  });

  it('keeps GST in the tax column and does not add a platform fee the total excludes', () => {
    const doc = buildDietInvoiceDocument({
      quote: {
        diet_plan_name: 'AyurMuni 3-Month Wellness Journey',
        fees: { gst_percent: '18.00' },
        summary: {
          lines: [
            { amount: 5, effect: 'add', key: 'listed_price', label: 'Diet plan price' },
            { amount: 0.9, effect: 'add', key: 'platform_fee', label: 'Platform fee' },
            { amount: 0.9, effect: 'add', key: 'gst', label: 'GST' },
          ],
          total_payable_amount: 5.9,
        },
        total_payable_amount: '5.90',
      },
    });
    expect(doc.lineItems).toHaveLength(1);
    expect(doc.lineItems[0].description).toBe('AyurMuni 3-Month Wellness Journey');
    expect(doc.lineItems[0].rate).toBe('5.00');
    expect(doc.lineItems[0].taxableValue).toBe('5.00');
    expect(doc.lineItems[0].total).toBe('5.00');
    expect(doc.totals.map((row) => row.value)).toEqual(['1', '-', '5.00', '5.00']);
    expect(doc.taxBreakdown).toEqual([{ type: 'IGST', rate: '18%', amount: '0.90' }]);
    expect(doc.grandTotal).toBe('5.90');
  });

  it('shows a platform fee as its own taxable line when the payable total includes it', () => {
    const doc = buildDietInvoiceDocument({
      quote: {
        diet_plan_name: 'Diet plan',
        fees: { gst_percent: '18' },
        summary: {
          lines: [
            { amount: 500, effect: 'add', key: 'listed_price', label: 'Diet plan price' },
            { amount: 10, effect: 'add', key: 'platform_fee', label: 'Platform fee' },
            { amount: 90, effect: 'add', key: 'gst', label: 'GST' },
          ],
          total_payable_amount: 600,
        },
      },
    });
    expect(doc.lineItems.map((row) => [row.description, row.taxableValue, row.total])).toEqual([
      ['Diet plan', '500.00', '500.00'],
      ['Platform fee', '10.00', '10.00'],
    ]);
    expect(doc.totals.map((row) => row.value)).toEqual(['1', '-', '510.00', '510.00']);
    expect(doc.taxBreakdown).toEqual([{ type: 'IGST', rate: '18%', amount: '90.00' }]);
    expect(doc.grandTotal).toBe('600.00');
  });
});
