import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/productService', () => ({
  getProductByVariant: vi.fn(),
}));

import { getProductByVariant } from '../src/services/productService';
import {
  findRemovedVariantIds,
  inspectCartVariants,
  isCartLineRemoved,
  isVariantListed,
  readVariantStockQty,
  withoutBlockedCheckoutItems,
} from '../src/cart/availability';
import { mapCartProduct } from '../src/cart/mapCart';

describe('removed cart products', () => {
  beforeEach(() => {
    getProductByVariant.mockReset();
  });

  it('reads an inactive or deleted product off the cart line', () => {
    expect(isCartLineRemoved({ variant: { is_active: false } })).toBe(true);
    expect(isCartLineRemoved({ product: { is_deleted: true } })).toBe(true);
    expect(isCartLineRemoved({ variant: null, variant_id: 'v1', name: 'Ashwagandha' })).toBe(true);
    expect(isCartLineRemoved({ variant: { is_active: true, quantity: 4 }, name: 'Ashwagandha' })).toBe(false);
  });

  it('marks a removed cart line so it cannot be purchased', () => {
    const line = mapCartProduct({
      id: 'c1',
      quantity: 2,
      variant_id: 'v1',
      product_name: 'Ashwagandha',
      selling_price: 100,
      variant: { is_active: false, variant_title: 'Ashwagandha' },
    });
    expect(line._isRemoved).toBe(true);
    expect(line._isOutOfStock).toBe(true);
  });

  it('treats a missing catalog product as not available and ignores timeouts', () => {
    expect(isVariantListed({ success: true, data: { results: [] } }, 'v1')).toBe(false);
    expect(isVariantListed({ success: false, status: 404, message: 'Not found' }, 'v1')).toBe(false);
    expect(
      isVariantListed(
        { success: true, data: { id: 'p1', variants: [{ id: 'v1', is_active: false }] } },
        'v1',
      ),
    ).toBe(false);
    expect(
      isVariantListed(
        { success: true, data: { id: 'p1', variants: [{ id: 'v1', is_active: true }] } },
        'v1',
      ),
    ).toBe(true);
    expect(isVariantListed({ success: false, timeout: true, message: 'Request timed out' }, 'v1')).toBe(true);
  });

  it('drops out-of-stock and removed lines before checkout totals them', () => {
    const lines = [
      { id: 'ok', variant_id: 'v1', price: 100, quantity: 1 },
      { id: 'oos', variant_id: 'v2', price: 549, quantity: 1, _isOutOfStock: true },
      { id: 'gone', variant_id: 'v3', price: 2124, quantity: 1 },
    ];
    const kept = withoutBlockedCheckoutItems(lines, ['v3']);
    expect(kept.map((line) => line.id)).toEqual(['ok']);
  });

  it('reads live stock from the catalog variant, not the cart quantity', () => {
    const response = {
      success: true,
      data: {
        id: 'p1',
        variants: [
          { id: 'v200', quantity: 22, selling_price: '949.00' },
          { id: 'v100', quantity: 49 },
        ],
      },
    };
    expect(readVariantStockQty(response, 'v200')).toBe(22);
    expect(readVariantStockQty(response, 'v100')).toBe(49);
  });

  it('collects variant ids the store no longer lists', async () => {
    getProductByVariant.mockImplementation(async (id) =>
      id === 'gone'
        ? { success: true, data: { results: [] } }
        : { success: true, data: { id: 'p1', variants: [{ id, is_active: true }] } },
    );
    await expect(findRemovedVariantIds(['gone', 'live', 'gone'])).resolves.toEqual(['gone']);
  });

  it('returns stock for listed variants and zero for removed ones', async () => {
    getProductByVariant.mockImplementation(async (id) =>
      id === 'gone'
        ? { success: true, data: { results: [] } }
        : { success: true, data: { id: 'p1', variants: [{ id, quantity: 22, is_active: true }] } },
    );
    await expect(inspectCartVariants(['v200', 'gone'])).resolves.toEqual({
      removedIds: ['gone'],
      stockById: { v200: 22, gone: 0 },
    });
  });
});
