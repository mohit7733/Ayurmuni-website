import { describe, expect, it } from 'vitest';
import { buildPlanReceiptDocument } from '../src/documents/planReceipt.js';

describe('care plan receipt', () => {
  it('prints the server GST and skips a zero platform fee', () => {
    const doc = buildPlanReceiptDocument({
      plan: {
        id: '3287d0ef-2ef6-4c23-bb38-69359cbec36c',
        name: 'AyurMuni 3-Month Wellness Journey',
        status: 'active',
        paid_price: '3538.82',
        paid_at: '2026-08-07T10:00:00.000Z',
        fees: {
          selling_price: '2999.00',
          gst_percent: '18',
          gst_amount: '539.82',
          platform_fee: '0.00',
          total_payable_amount: '3538.82',
        },
      },
      profile: { first_name: 'Rohit', last_name: 'Sharma' },
    });
    expect(doc.documentHeading).toBe('INVOICE');
    expect(doc.brand).toBe('AyurMuni');
    expect(doc.shipTo).toBeNull();
    expect(doc.showSignature).toBe(false);
    expect(doc.hideDeclaration).toBe(true);
    expect(doc.billTo.lines[0]).toBe('Rohit Sharma');
    expect(doc.lineItems.map((row) => row.description)).toEqual(['AyurMuni 3-Month Wellness Journey']);
    expect(doc.lineItems[0].taxableValue).toBe('2999.00');
    expect(doc.lineItems[0].total).toBe('2999.00');
    expect(doc.totals.map((row) => row.value)).toEqual(['1', '-', '2999.00', '2999.00']);
    expect(doc.taxBreakdown).toEqual([{ type: 'IGST', rate: '18%', amount: '539.82' }]);
    expect(doc.grandTotal).toBe('3538.82');
    expect(doc.rightMeta.find((row) => row.label === 'Payment Status')).toBeUndefined();
    expect(doc.leftMeta.find((row) => row.label === 'Invoice Code')).toBeUndefined();
  });

  it('splits GST out of the paid amount and does not call an active plan a payment status', () => {
    const doc = buildPlanReceiptDocument({
      plan: {
        id: 'buy-1',
        name: 'AyurMuni 3-Month Wellness Journey',
        status: 'active',
        paid_price: '1.18',
        currency: 'INR',
      },
      catalog: {
        fees: {
          selling: 1,
          gstPercent: 18,
          gstAmount: 0.18,
          totalPayable: 1.18,
        },
      },
    });
    expect(doc.rightMeta.find((row) => row.label === 'Payment Status')).toBeUndefined();
    expect(doc.lineItems[0].taxableValue).toBe('1.00');
    expect(doc.lineItems[0].total).toBe('1.00');
    expect(doc.taxBreakdown[0].amount).toBe('0.18');
    expect(doc.grandTotal).toBe('1.18');
  });

  it('uses the paid amount alone when the purchase has no GST breakdown', () => {
    const doc = buildPlanReceiptDocument({
      plan: { id: 'plan-1', name: 'Wellness Journey', status: 'active', paid_price: 499 },
    });
    expect(doc.lineItems).toHaveLength(1);
    expect(doc.taxBreakdown[0].amount).toBe('0.00');
    expect(doc.lineItems[0].total).toBe('499.00');
    expect(doc.grandTotal).toBe('499.00');
  });
});
