import { describe, expect, it } from 'vitest';
import { escapeHtml, renderDocumentHtml } from '../src/documents/documentHtml.js';
import {
  buildPrescriptionDocument,
  buildReceiptDocument,
  consultationInvoiceDate,
  formatInvoiceDate,
} from '../src/documents/documentData.js';

const receipt = {
  consultation_id: 'c-123',
  payment_id: 'p-9',
  consultation_fees: 499,
  amount: 519,
  info: { doctor_name: 'Dr. Rao', doctor_specialization: ['Ayurveda', 'Panchakarma'] },
  patient: { name: 'Asha', phone_number: '9999999999' },
  administrative_charges: 20,
  payment_status: 'captured',
};

const rx = {
  doctor: { doctor_name: 'Dr. Rao', doctor_specialization: ['Ayurveda'] },
  patient: { patient_name: 'Asha', age: 30, gender: 'female' },
  appointment: { appointment_date: '2026-10-01', consultation_id: 'c-1' },
  prescription: {
    id: 'rx-1',
    diagnosis: 'Amlapitta',
    items: [{ medicine_name: 'Avipattikar', quantity: 2, price: 100 }],
    do_list: ['Eat warm food'],
  },
};

describe('document html', () => {
  it('escapes markup', () => {
    expect(escapeHtml('<b>&"x"</b>')).toBe('&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;');
  });

  it('renders a bordered receipt with line items, totals and signature', () => {
    const html = renderDocumentHtml(buildReceiptDocument(receipt), 'Receipt');
    expect(html).toContain('Sender:');
    expect(html).toContain('Online Consultation');
    expect(html).not.toContain('Online Consultation -');
    const withGst = buildReceiptDocument({
      ...receipt,
      consultation_fees: 0.99,
      gst_amount: 0.18,
      gst_percent: 18,
      amount: 1.17,
      administrative_charges: 0,
    });
    expect(withGst.lineItems[0].total).toBe('0.99');
    expect(withGst.lineItems[0].taxableValue).toBe('0.99');
    expect(withGst.taxBreakdown).toEqual([{ type: 'IGST', rate: '18%', amount: '0.18' }]);
    expect(withGst.grandTotal).toBe('1.17');
    const covered = buildReceiptDocument({
      consultation_fees: 199,
      gst_amount: 0,
      gst_percent: 18,
      amount: 0,
      payment_method: 'package',
      payment_information: { source: 'package_entitlement' },
      package: { name: 'AyurMuni 3-Month Wellness Journey' },
    });
    expect(covered.lineItems[0].total).toBe('199.00');
    expect(covered.lineItems[0].taxableValue).toBe('199.00');
    expect(covered.taxBreakdown).toEqual([{ type: 'IGST', rate: '18%', amount: '35.82' }]);
    expect(covered.grandTotal).toBe('234.82');
    expect(covered.amountDue).toBe('0.00');
    expect(html).toContain('Administrative charges');
    expect(html).toContain('<th>S.No</th>');
    const coded = buildReceiptDocument({
      ...receipt,
      payment_information: { invoice_no: 'CON-INV-9' },
    });
    expect(coded.leftMeta).toContainEqual({ label: 'Invoice Code', value: 'CON-INV-9' });
    expect(html).toContain('Amount (INR)');
    expect(html).toContain('Tax Breakdown');
    expect(html).not.toContain('IGST (INR)');
    expect(html).toContain('This is a computer generated Invoice');
    expect(html).not.toContain('For Dr. Rao');
    expect(html).not.toContain('Declaration-');
    expect(html).toContain('@page { size: A4');
  });

  it('uses the payment date, not the 7 December visit date', () => {
    expect(consultationInvoiceDate({ date: '07-Dec-2026' })).toBe('');
    expect(
      consultationInvoiceDate({
        date: '07-Dec-2026',
        payment: { paid_at: '2026-11-20T08:30:00.000Z' },
      }),
    ).toBe('2026-11-20T08:30:00.000Z');
    expect(
      consultationInvoiceDate({
        date: '07-Dec-2026',
        paid_at: '2026-11-21T08:30:00.000Z',
      }),
    ).toBe('2026-11-21T08:30:00.000Z');
    expect(
      consultationInvoiceDate({
        date: '07-Dec-2026',
        payment: { history: [{ status: 'paid', at: '2026-11-22T08:30:00.000Z' }] },
      }),
    ).toBe('2026-11-22T08:30:00.000Z');
    expect(
      consultationInvoiceDate({
        date: '07-Dec-2026',
        package: { booked_at: '2026-11-02T04:00:00.000Z' },
      }),
    ).toBe('2026-11-02T04:00:00.000Z');
    expect(
      consultationInvoiceDate({
        date: '07-Dec-2026',
        package: { starts_at: '2026-11-15T09:00:00.000Z' },
      }),
    ).toBe('2026-11-15T09:00:00.000Z');
    expect(formatInvoiceDate(1790067057)).toBe('22-Sep-2026');
    expect(formatInvoiceDate('1790067057')).toBe('22-Sep-2026');
    const dated = buildReceiptDocument({
      ...receipt,
      payment: { created_at: 1790067057, id: 'pay_Tf1TbCOCYxOGEg' },
      payment_information: { invoice_no: 'RCP-54432', receipt: 'pay_Tf1TbCOCYxOGEg' },
    });
    expect(dated.leftMeta.find((row) => row.label === 'Invoice Date').value).toBe('22-Sep-2026');
    expect(dated.leftMeta.find((row) => row.label === 'Invoice Code').value).toBe('RCP-54432');
  });

  it('builds the prescription document like the app (medicines, sections, physician)', () => {
    const input = buildPrescriptionDocument(rx);
    expect(input.documentHeading).toBe('PRESCRIPTION');
    expect(input.lineItems[0].description).toContain('Avipattikar');
    expect(input.lineItems[0].qty).toBe('2');
    expect(input.lineItems[0].rate).toBeUndefined();
    const titles = input.sections.map((s) => s.title);
    expect(titles).toContain('Prescribing Physician');
    expect(titles).not.toContain('Medicine Price Summary');
    const html = renderDocumentHtml(input);
    expect(html).toContain('Prescribed Medicine');
    expect(html).toContain('Avipattikar');
    expect(html).toContain('Prescribing Physician');
    expect(html).not.toContain('Taxable Value');
    expect(html).not.toContain('100.00');
  });

  it('prints the consultation fee at the end, not on a medicine row', () => {
    const input = buildPrescriptionDocument({
      ...rx,
      payment: { consultation_fee: 499, payment_method: 'upi', payment_status: 'success' },
    });
    expect(input.lineItems[0].description).toBe('Avipattikar');
    expect(JSON.stringify(input.lineItems)).not.toContain('499');
    const html = renderDocumentHtml(input);
    expect(html).toContain('Consultation amount');
    expect(html).toContain('499.00');
    expect(html.indexOf('Avipattikar')).toBeLessThan(html.indexOf('Consultation amount'));
  });

  it('shows a placeholder row when there are no medicines', () => {
    const input = buildPrescriptionDocument({ ...rx, prescription: { id: 'rx-2' } });
    expect(input.lineItems[0].description).toBe('No medicines prescribed');
  });

  it('never injects raw html from data', () => {
    const html = renderDocumentHtml(
      buildReceiptDocument({ ...receipt, patient: { name: '<script>x</script>' } }),
    );
    expect(html).not.toContain('<script>x</script>');
  });
});
