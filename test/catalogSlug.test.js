import { describe, expect, it } from 'vitest';
import {
  catalogDetailPath,
  catalogPackSlug,
  catalogRequestParts,
  catalogSlug,
  isCatalogId,
} from '../src/site/catalogSlug.js';
import { catalogHref } from '../src/site/catalogLinks.js';
import { resolveCatalogRequest } from '../src/site/catalogIndex.js';

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('catalog slugs', () => {
  it('builds the sheet example from the product name and pack size', () => {
    expect(isCatalogId('68fabb12-fae7-4a36-9770-cce6d31e1440')).toBe(true);
    expect(catalogPackSlug({ size: '100', weightage: 'g' })).toBe('100g');
    expect(catalogSlug('Vitamin-C Facial Cleanser', { size: '100', weightage: 'g' })).toBe(
      'vitamin-c-facial-cleanser-100g',
    );
    expect(catalogSlug('Amrutam Ayushkey Kwath - 110 g', { size: '110 g' })).toBe(
      'amrutam-ayushkey-kwath-110g',
    );
    expect(
      catalogDetailPath('Vitamin-C Facial Cleanser', { size: '100', weightage: 'g' }, { itemType: 'product' }),
    ).toBe('/products/vitamin-c-facial-cleanser-100g');
    expect(
      catalogHref(
        {
          id: 'cart-line-1',
          cart_item_id: 'cart-line-1',
          name: 'Amrutam Ayushkey Kwath - 110 g',
          size: '110 g',
          item_type: 'medicine',
        },
        '/products',
      ),
    ).toBe('/medicines/amrutam-ayushkey-kwath-110g');
    expect(catalogRequestParts('/product/68fabb12-fae7-4a36-9770-cce6d31e1440')).toEqual({
      prefix: '/products',
      key: '68fabb12-fae7-4a36-9770-cce6d31e1440',
      alias: true,
    });
  });

  it('redirects an old product ID to the readable link', async () => {
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes('customers/dashboard/categories/')) {
        return jsonResponse({
          data: [
            { id: 'prod-cat', name: 'Products' },
            { id: 'med-cat', name: 'Medicine' },
          ],
        });
      }
      if (href.includes('service_category_id=prod-cat')) {
        return jsonResponse({
          data: {
            next: null,
            results: [
              {
                variant_id: '68fabb12-fae7-4a36-9770-cce6d31e1440',
                product_id: 'prod-1',
                product_name: 'Vitamin-C Facial Cleanser',
                item_type: 'product',
              },
            ],
          },
        });
      }
      if (href.includes('service_category_id=med-cat')) {
        return jsonResponse({ data: { next: null, results: [] } });
      }
      if (href.includes('variant_id=68fabb12-fae7-4a36-9770-cce6d31e1440')) {
        return jsonResponse({
          success: true,
          data: {
            id: 'prod-1',
            name: 'Vitamin-C Facial Cleanser',
            item_type: 'product',
            variants: [
              {
                id: '68fabb12-fae7-4a36-9770-cce6d31e1440',
                size: '100',
                weightage: 'g',
              },
            ],
          },
        });
      }
      return jsonResponse({}, 404);
    };

    await expect(
      resolveCatalogRequest('/products/68fabb12-fae7-4a36-9770-cce6d31e1440', {
        apiBase: 'https://api.example/',
        fetchImpl,
      }),
    ).resolves.toMatchObject({
      redirect: '/products/vitamin-c-facial-cleanser-100g',
    });

    await expect(
      resolveCatalogRequest('/products/vitamin-c-facial-cleanser-100g', {
        apiBase: 'https://api.example/',
        fetchImpl,
      }),
    ).resolves.toMatchObject({
      variantId: '68fabb12-fae7-4a36-9770-cce6d31e1440',
    });
  });
});
