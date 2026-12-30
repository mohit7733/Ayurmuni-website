import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiClient = vi.fn();
const getData = vi.fn();

vi.mock('../src/services/apiClient', () => ({
  apiClient: (...args) => apiClient(...args),
  invalidateApiCache: vi.fn(),
}));
vi.mock('../src/common/utils', () => ({
  Utils: {
    getData: (...args) => getData(...args),
  },
}));

describe('logged-out search', () => {
  beforeEach(() => {
    vi.resetModules();
    apiClient.mockReset();
    getData.mockReset();
  });

  it('uses customers/search/ when there is no session token', async () => {
    getData.mockResolvedValue(null);
    apiClient.mockResolvedValue({
      success: true,
      status: 200,
      data: {
        products: { results: [{ variant_id: 'v1', product_name: 'Amrutam Ashwagandha Churna' }], has_more: false },
        doctors: { results: [{ id: 'd1', full_name: 'Dr. CKk Khanna' }], has_more: false },
      },
    });

    const { globalSearch } = await import('../src/services/globalSearchService.js');
    const result = await globalSearch({ search: 'khanna', page: 1, page_size: 10 });

    expect(apiClient).toHaveBeenCalledTimes(1);
    expect(String(apiClient.mock.calls[0][0])).toContain('customers/search/?');
    expect(apiClient.mock.calls[0][2]).toBe(false);
    expect(result.grouped.products.map((hit) => hit.title)).toEqual(['Amrutam Ashwagandha Churna']);
    expect(result.grouped.doctors.map((hit) => hit.title)).toEqual(['Dr. CKk Khanna']);
  });

  it('falls back to public catalog endpoints if search still returns 401 without a token', async () => {
    getData.mockResolvedValue(null);
    apiClient.mockImplementation(async (endpoint) => {
      const url = String(endpoint);
      if (url.startsWith('customers/search/')) {
        return { success: false, status: 401 };
      }
      if (url.startsWith('customers/products/')) {
        return {
          success: true,
          data: { next: null, results: [{ variant_id: 'v1', product_name: 'Amrutam Ashwagandha Churna', item_type: 'product' }] },
        };
      }
      if (url.startsWith('customers/doctors/')) {
        return { success: true, data: { next: null, results: [{ id: 'd1', full_name: 'Dr. CKk Khanna' }] } };
      }
      return { success: true, data: { results: [] } };
    });

    const { globalSearch } = await import('../src/services/globalSearchService.js');
    const result = await globalSearch({ search: 'khanna', page: 1, page_size: 10 });

    const urls = apiClient.mock.calls.map((call) => String(call[0]));
    expect(urls[0]).toContain('customers/search/?');
    expect(urls.some((url) => url.startsWith('customers/doctors/'))).toBe(true);
    expect(result.grouped.doctors.map((hit) => hit.title)).toEqual(['Dr. CKk Khanna']);
  });

  it('sends the session token with customers/search/ when one is present', async () => {
    getData.mockResolvedValue('token-1');
    apiClient.mockResolvedValue({
      success: true,
      data: { products: { results: [{ variant_id: 'v2', product_name: 'Triphala' }], has_more: false } },
    });

    const { globalSearch } = await import('../src/services/globalSearchService.js');
    const result = await globalSearch('triphala');

    expect(String(apiClient.mock.calls[0][0])).toContain('customers/search/?');
    expect(apiClient.mock.calls[0][2]).toBe(true);
    expect(result.grouped.products.map((hit) => hit.title)).toEqual(['Triphala']);
  });
});
