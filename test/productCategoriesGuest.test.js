import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiClient } = vi.hoisted(() => ({
  apiClient: vi.fn(),
}));

vi.mock('../src/services/apiClient', () => ({
  apiClient: (...args) => apiClient(...args),
}));

import {
  categoriesFromProductDetails,
  getProductCategories,
} from '../src/services/productService.js';

describe('categoriesFromProductDetails', () => {
  const details = [
    {
      product_category_id: 'hair',
      product_category_name: 'Hair Care',
      product_subcategory_id: 'oil',
      product_subcategory: 'Hair Oil',
      service_category_id: 'products',
    },
    {
      product_category_id: 'hair',
      product_category_name: 'Hair Care',
      product_subcategory_id: 'pack',
      product_subcategory: 'Hair Pack',
      service_category_id: 'products',
    },
    {
      product_category_id: 'digest',
      product_category_name: 'Digestive Care',
      product_subcategory_id: 'powder',
      product_subcategory: 'Powder',
      service_category_id: 'products',
    },
  ];

  it('collects unique parent categories', () => {
    expect(categoriesFromProductDetails(details)).toEqual([
      { id: 'hair', name: 'Hair Care' },
      { id: 'digest', name: 'Digestive Care' },
    ]);
  });

  it('collects subcategories for one parent', () => {
    expect(categoriesFromProductDetails(details, 'hair')).toEqual([
      { id: 'oil', name: 'Hair Oil', parent_id: 'hair', image_url: '' },
      { id: 'pack', name: 'Hair Pack', parent_id: 'hair', image_url: '' },
    ]);
  });
});

describe('getProductCategories guest fallback', () => {
  beforeEach(() => {
    apiClient.mockReset();
  });

  it('returns the categories API payload when it succeeds', async () => {
    apiClient.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'hair', name: 'Hair Care' }],
    });

    await expect(getProductCategories()).resolves.toEqual({
      success: true,
      data: [{ id: 'hair', name: 'Hair Care' }],
    });
    expect(apiClient).toHaveBeenCalledTimes(1);
  });

  it('builds filters from public products when categories require login', async () => {
    apiClient.mockImplementation(async (endpoint) => {
      if (String(endpoint).startsWith('customers/product-categories/')) {
        return { success: false, status: 401 };
      }
      if (String(endpoint).includes('variant_id=v-hair')) {
        return {
          success: true,
          data: {
            product_category_id: 'hair',
            product_category_name: 'Hair Care',
            service_category_id: 'products',
          },
        };
      }
      if (String(endpoint).includes('variant_id=v-digest')) {
        return {
          success: true,
          data: {
            product_category_id: 'digest',
            product_category_name: 'Digestive Care',
            service_category_id: 'products',
          },
        };
      }
      if (String(endpoint).startsWith('customers/products/')) {
        return {
          success: true,
          data: {
            count: 2,
            page: 1,
            results: [
              { product_id: 'p1', variant_id: 'v-hair' },
              { product_id: 'p2', variant_id: 'v-digest' },
            ],
          },
        };
      }
      return { success: false };
    });

    await expect(getProductCategories()).resolves.toEqual({
      success: true,
      data: [
        { id: 'hair', name: 'Hair Care' },
        { id: 'digest', name: 'Digestive Care' },
      ],
    });
  });
});
