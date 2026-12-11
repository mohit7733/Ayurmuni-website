import { describe, expect, it } from 'vitest';
import { renderDocumentHtml } from '../src/documents/documentHtml.js';
import { buildOrderInvoiceDocument, orderItemName } from '../src/documents/orderInvoice.js';

describe('product invoice', () => {
  it('prints the product name instead of a blank description', () => {
    const item = {
      quantity: 1,
      selling_price: 1199,
      unicommerce_gst_class: { tax_percentage: 5 },
      variant: { variant_title: 'Ashwagandha Capsules' },
    };
    expect(orderItemName(item, 0)).toBe('Ashwagandha Capsules');
    const doc = buildOrderInvoiceDocument({
      id: '10',
      order_code: 'ORD-20261112-000010',
      created_at: '2026-11-12T10:00:00.000Z',
      invoice_date: '2026-11-23T10:00:00.000Z',
      invoice_code: 'INS0050',
      total_amount: 1199,
      order_status: 'delivered',
      payment_status: 'success',
      customer_name: 'Mohit Beniwal',
      items: [item],
    });
    expect(doc.lineItems[0].description).toBe('Ashwagandha Capsules');
    expect(doc.lineItems[0].rate).toBe('1141.90');
    expect(doc.lineItems[0].taxableValue).toBe('1141.90');
    expect(doc.lineItems[0].total).toBe('1141.90');
    expect(doc.totals.map((row) => row.value)).toEqual(['1', '', '1141.90', '1141.90']);
    expect(doc.taxBreakdown).toEqual([{ type: 'IGST', rate: '5%', amount: '57.10' }]);
    expect(doc.grandTotal).toBe('1199.00');

    const html = renderDocumentHtml(doc, 'Invoice');
    expect(html).toContain('Ashwagandha Capsules');
    expect(html).not.toContain('<td>-</td><td class="num">1</td>');
    expect(html).toContain('Amount (INR)');
    expect(html).toContain('Sender:');
    expect(html).toContain('Invoice Code');
    expect(html).toContain('INS0050');
    expect(html).toContain('ORD-20261112-000010');
    expect(html).toContain('This is a computer generated Invoice');
    expect(html).toContain('INVOICE');
    expect(html).toContain('Payment Status');
    expect(html).toContain('Paid');
  });

  it('reads a product name from any of the order fields', () => {
    expect(orderItemName({ product_name: 'Triphala' }, 0)).toBe('Triphala');
    expect(orderItemName({ name: 'Chyawanprash' }, 1)).toBe('Chyawanprash');
    expect(orderItemName({ product: { name: 'Brahmi' } }, 2)).toBe('Brahmi');
    expect(orderItemName({}, 3)).toBe('Product 4');
  });

  it('adds a discount row when a discount was given and keeps the paid total', () => {
    const doc = buildOrderInvoiceDocument({
      order_code: 'ORD-1',
      created_at: '2026-11-12',
      total_amount: 945,
      total_discount: 100,
      coupon_code: 'SAVE100',
      items: [
        {
          product_name: 'Ashwagandha Capsules',
          quantity: 1,
          selling_price: 1000,
          unicommerce_gst_class: { tax_percentage: 5 },
        },
      ],
    });
    expect(doc.lineItems.map((row) => row.description)).toEqual([
      'Ashwagandha Capsules',
      'Discount (SAVE100)',
    ]);
    expect(doc.lineItems[1].taxableValue).toBe('-100.00');
    expect(doc.lineItems[1].total).toBe('-100.00');
    expect(doc.grandTotal).toBe('945.00');
    expect(doc.totals[3].value).toBe('900.00');
    const html = renderDocumentHtml(doc);
    expect(html).toContain('Ashwagandha Capsules');
    expect(html).toContain('Discount (SAVE100)');
  });

  it('uses the server GST and extra charges from the order summary', () => {
    const doc = buildOrderInvoiceDocument({
      order_code: 'ORD-3',
      total_amount: 1169,
      items: [
        {
          product_name: 'Ashwagandha Capsules',
          quantity: 1,
          selling_price: 1000,
          unicommerce_gst_class: { tax_percentage: 5 },
        },
      ],
      summary: {
        product_gst: 90,
        platform_fee: 40,
        delivery_amount: 39,
        cod_charges: 0,
      },
    });
    expect(doc.lineItems.map((row) => row.description)).toEqual([
      'Ashwagandha Capsules',
      'Shipping',
      'Platform fee',
    ]);
    expect(doc.lineItems[1].taxableValue).toBe('39.00');
    expect(doc.lineItems[2].taxableValue).toBe('40.00');
    expect(doc.taxBreakdown[0].amount).toBe('90.00');
    expect(doc.grandTotal).toBe('1169.00');
  });

  it('does not invent GST when the server charged none', () => {
    const doc = buildOrderInvoiceDocument({
      order_code: 'ORD-4',
      total_amount: 1000,
      items: [
        {
          product_name: 'Triphala',
          quantity: 1,
          selling_price: 1000,
          unicommerce_gst_class: { tax_percentage: 12 },
        },
      ],
      summary: { product_gst: 0, platform_fee: 0, delivery_amount: 0 },
    });
    expect(doc.lineItems).toHaveLength(1);
    expect(doc.lineItems[0].total).toBe('1000.00');
    expect(doc.taxBreakdown).toEqual([{ type: 'IGST', rate: '-', amount: '0.00' }]);
    expect(doc.totals[3].value).toBe('1000.00');
    expect(doc.grandTotal).toBe('1000.00');
  });

  it('uses the same invoice layout for a name that only exists on the variant', () => {
    const html = renderDocumentHtml(
      buildOrderInvoiceDocument({
        order_code: 'ORD-2',
        total_amount: 200,
        items: [{ variant: { variant_title: 'Neem Tablets' }, quantity: 2, selling_price: 100 }],
      }),
    );
    expect(html).toContain('Neem Tablets');
    expect(html).toContain('Bill To:');
    expect(html).toContain('E. &amp; OE.');
    expect(html).toContain('Tax Payable on reverse charge basis:');
  });
});
