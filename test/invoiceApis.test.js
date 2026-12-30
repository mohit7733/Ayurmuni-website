import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiClient = vi.fn();
vi.mock('../src/services/apiClient', () => ({
  apiClient: (...args) => apiClient(...args),
  invalidateApiCache: vi.fn(),
}));
vi.mock('../src/common/utils', () => ({
  Utils: {
    getData: vi.fn(async () => ({ first_name: 'Cached', last_name: 'User' })),
  },
}));

const called = (needle) => apiClient.mock.calls.map((call) => String(call[0])).filter((url) => url.includes(needle));

describe('invoice APIs match the app', () => {
  beforeEach(() => {
    vi.resetModules();
    apiClient.mockReset();
  });

  it('loads one care-plan catalog row with packages/plans/?id=', async () => {
    apiClient.mockResolvedValue({
      success: true,
      data: { results: [{ id: 'pkg-9', name: 'Wellness Journey', fees: { gst_amount: '10' } }] },
    });
    const { getPackagePlanById } = await import('../src/services/packageService.js');
    await expect(getPackagePlanById('pkg-9')).resolves.toMatchObject({ id: 'pkg-9', name: 'Wellness Journey' });
    expect(apiClient.mock.calls[0][0]).toBe('packages/plans/?id=pkg-9');
  });

  it('builds the consultation receipt from the receipt and consultation detail APIs', async () => {
    const { receiptFromConsultationDetail, mergeReceiptPayment } = await import(
      '../src/utils/consultationReceiptUtils.js'
    );
    const fromDetail = receiptFromConsultationDetail({
      data: {
        consultation_id: 'c-1',
        doctor: { doctor_name: 'Dr. Meera', doctor_id: 'd-1' },
        patient: { patient_name: 'Rohit' },
        payment: { status: 'success', consultation_fee: 499, summary: { gst_amount: 40 } },
      },
    });
    expect(fromDetail.consultation_id).toBe('c-1');
    expect(fromDetail.patient_name).toBe('Rohit');
    expect(fromDetail.payment.consultation_fee).toBe(499);
    const merged = {
      ...fromDetail,
      consultation_fees: 499,
      ...mergeReceiptPayment({ consultation_fees: 499 }, fromDetail.payment),
    };
    expect(merged.summary.gst_amount).toBe(40);
  });

  it('loads an order invoice from order detail, address, and profile', async () => {
    apiClient.mockImplementation(async (url) => {
      if (String(url).startsWith('order/')) {
        return {
          success: true,
          data: {
            id: 'ord-1',
            order_code: 'ORD-1',
            delivery_address_id: 'addr-2',
            items: [{ quantity: 1, selling_price: 100, variant: { variant_title: 'Oil' } }],
          },
        };
      }
      if (String(url).startsWith('customers/address/')) {
        return { success: true, data: [{ id: 'addr-2', address_line1: '12 MG Road', city: 'Delhi' }] };
      }
      if (String(url).startsWith('customers/profile/')) {
        return { success: true, data: { first_name: 'Rohit', last_name: 'Sharma' } };
      }
      return { success: false };
    });

    const { loadOrderForInvoice } = await import('../src/documents/orderInvoiceSource.js');
    const invoiceOrder = await loadOrderForInvoice({ id: 'ord-1' });

    expect(called('order/ord-1/')).toEqual(['order/ord-1/']);
    expect(called('customers/address/')).toEqual(['customers/address/']);
    expect(called('customers/profile/')).toEqual(['customers/profile/']);
    expect(called('invoice')).toEqual([]);
    expect(invoiceOrder.items[0].variant.variant_title).toBe('Oil');
    expect(invoiceOrder.delivery_address.city).toBe('Delhi');
    expect(invoiceOrder.customer_name).toBe('Rohit Sharma');
  });

  it('keeps diet invoice amounts on diet/fee-quote/', async () => {
    apiClient.mockResolvedValue({ success: true, data: { fees: { total_payable_amount: '100' } } });
    const { getDietFeeQuote } = await import('../src/services/dietService.js');
    await getDietFeeQuote('plan-3');
    expect(apiClient.mock.calls[0][0]).toBe('diet/fee-quote/?diet_plan_id=plan-3');
  });
});
