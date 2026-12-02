import { describe, expect, it } from 'vitest';
import { createDocumentPdfBytes } from '../src/documents/documentPdf';

describe('createDocumentPdfBytes', () => {
  it('builds a downloadable invoice PDF', () => {
    const bytes = createDocumentPdfBytes({
      variant: 'invoice',
      from: { title: 'From', lines: ['TruIndya Wellness Private Limited', 'Gurugram'] },
      billTo: { title: 'Bill To', lines: ['Krishna'] },
      shipTo: { title: 'Ship To', lines: ['Krishna'] },
      leftMeta: [
        { label: 'Invoice Date', value: '30-Nov-2026' },
        { label: 'Invoice Code', value: 'RCP-54432' },
        { label: 'Payment ID', value: 'pay_140084069abcdefghijklmnopqrstuvwxyz' },
        { label: 'Order ID', value: 'c2c78b96f7f0c4061829817787abcdef0123456789' },
      ],
      rightMeta: [
        { label: 'Consultation No', value: 'CON-D3308' },
        { label: 'Doctor', value: 'Akash Saxena' },
        { label: 'Payment Method', value: 'Net Banking' },
        {
          label: 'Payment source',
          value: 'Normal consultation · Net Banking · Ref C410C8E3',
        },
        { label: 'Payment Status', value: 'Success' },
      ],
      leftMetaTitle: 'Invoice Details-',
      lineItems: [
        {
          sno: 1,
          description: 'Online Consultation',
          qty: '1',
          rate: '1.00',
          taxableValue: '1.00',
          total: '1.00',
        },
      ],
      totals: [
        { label: 'Qty', value: '1' },
        { label: 'Rate', value: '-' },
        { label: 'Taxable', value: '1.00' },
        { label: 'Amount', value: '1.00' },
      ],
      taxBreakdown: [{ type: 'IGST', rate: '18%', amount: '0.17' }],
      grandTotal: '1.17',
      showSignature: true,
      signatoryFor: 'Akash Saxena',
      footerNote: 'This is a computer generated Invoice',
    });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBeGreaterThan(500);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded.slice(0, 8)).toContain('%PDF-1.');
    // Long unbroken IDs are hard-wrapped into the content stream.
    expect(decoded).toContain('c2c78b96f7f0c406');
    expect(decoded).toContain('Payment Status: Success');
    // Middle dots become ASCII hyphens (Helvetica can't draw ·); may wrap across lines.
    expect(decoded).toContain('Normal consultation - Net');
    expect(decoded).toContain('Banking - Ref C410C8E3');
    expect(decoded).not.toMatch(/[\u00B7\u2022]/);
    expect(decoded).toContain('Tax Breakdown');
    expect(decoded).toContain('(18%) Tj');
    expect(decoded).toContain('(0.17) Tj');
    expect(decoded).toContain('(Grand Total) Tj');
    expect(decoded).toContain('(1.17) Tj');
  });
});
