import { describe, expect, it } from 'vitest';
import { classifyPaymentStatus, resolveDocumentAccess } from '../src/payment/documentAccess';

describe('classifyPaymentStatus', () => {
  it('maps the payment words the APIs send', () => {
    expect(classifyPaymentStatus('success')).toBe('paid');
    expect(classifyPaymentStatus('captured')).toBe('paid');
    expect(classifyPaymentStatus('Paid')).toBe('paid');
    expect(classifyPaymentStatus('pending')).toBe('pending');
    expect(classifyPaymentStatus('processing')).toBe('processing');
    expect(classifyPaymentStatus('failed')).toBe('failed');
    expect(classifyPaymentStatus('partially_paid')).toBe('partially_paid');
    expect(classifyPaymentStatus('refunded')).toBe('refunded');
    expect(classifyPaymentStatus('partially_refunded')).toBe('partially_refunded');
    expect(classifyPaymentStatus('cancelled')).toBe('cancelled');
    expect(classifyPaymentStatus('')).toBe('');
  });
});

describe('resolveDocumentAccess', () => {
  it('shows an invoice after a successful order payment and hides it while pending or failed', () => {
    expect(resolveDocumentAccess({ payment_status: 'success', total_amount: 499 }, { kind: 'order' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ payment_status: 'pending', total_amount: 499 }, { kind: 'order' }).showInvoice).toBe(false);
    expect(resolveDocumentAccess({ payment_status: 'processing', total_amount: 499 }, { kind: 'order' }).showInvoice).toBe(false);
    expect(resolveDocumentAccess({ payment_status: 'failed', total_amount: 499 }, { kind: 'order' }).showInvoice).toBe(false);
  });

  it('keeps the invoice for refunds, partial payment, and a cancelled order that was paid', () => {
    expect(resolveDocumentAccess({ payment_status: 'refunded', total_amount: 499, refund_amount: 499 }, { kind: 'order' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ payment_status: 'partially_refunded', total_amount: 499, refund_amount: 100 }, { kind: 'order' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ payment_status: 'partially_paid', total_amount: 499 }, { kind: 'order' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ payment_status: 'cancelled', paid_price: 499, total_amount: 499 }, { kind: 'order' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ payment_status: 'cancelled', total_amount: 0 }, { kind: 'order' }).showInvoice).toBe(false);
  });

  it('does not offer a receipt download unless the payment row includes a file', () => {
    const paid = resolveDocumentAccess(
      { payment_status: 'success', total_amount: 499, payment: { status: 'success', amount: 499 } },
      { kind: 'order' },
    );
    expect(paid.receiptDownloads).toHaveLength(0);
    const withFile = resolveDocumentAccess(
      {
        payment_status: 'success',
        total_amount: 800,
        payments: [
          { id: 'a', status: 'success', amount: 500, receipt_url: 'https://files.example/a.pdf' },
          { id: 'b', status: 'failed', amount: 300, receipt_url: 'https://files.example/b.pdf' },
          { id: 'c', status: 'success', amount: 300, receipt_url: 'https://files.example/c.pdf' },
        ],
      },
      { kind: 'order' },
    );
    expect(withFile.receiptDownloads.map((row) => row.id)).toEqual(['a', 'c']);
    expect(withFile.showInvoice).toBe(true);
  });

  it('hides a care-plan invoice while payment is pending and keeps it after refund', () => {
    expect(resolveDocumentAccess({ status: 'pending', paid_price: 0, original_price: 10 }, { kind: 'plan' }).showInvoice).toBe(false);
    expect(resolveDocumentAccess({ status: 'active', paid_price: 118 }, { kind: 'plan' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ status: 'refunded', paid_price: 118 }, { kind: 'plan' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ payment_status: 'failed', status: 'active', paid_price: 118 }, { kind: 'plan' }).showInvoice).toBe(false);
  });

  it('uses a diet purchase flag and still obeys an explicit failed status', () => {
    expect(resolveDocumentAccess({ is_purchased: true, price: 999 }, { kind: 'diet' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ is_purchased: false, price: 999 }, { kind: 'diet' }).showInvoice).toBe(false);
    expect(resolveDocumentAccess({ is_paid: true, price: 5 }, { kind: 'diet' }).showInvoice).toBe(false);
    expect(resolveDocumentAccess({ is_purchased: true, payment_status: 'failed', price: 999 }, { kind: 'diet' }).showInvoice).toBe(false);
  });

  it('keeps a consultation invoice for a paid visit and a refunded payment', () => {
    expect(resolveDocumentAccess({ consultation_id: 'c1', payment_status: 'pending' }, { kind: 'consultation' }).showInvoice).toBe(false);
    expect(resolveDocumentAccess({ consultation_id: 'c1', payment_status: 'success' }, { kind: 'consultation' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ consultation_id: 'c1', payment_status: 'refunded', refund_amount: 499 }, { kind: 'consultation' }).showInvoice).toBe(true);
    expect(resolveDocumentAccess({ consultationId: 'c1' }, { kind: 'consultation' }).showInvoice).toBe(true);
  });
});
