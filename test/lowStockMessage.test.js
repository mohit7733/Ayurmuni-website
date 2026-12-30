import { describe, expect, it } from 'vitest';
import { getLowStockMessage, getProductStockDisplay, LOW_STOCK_THRESHOLD } from '../src/product/stock';

describe('shared low-stock message', () => {
  it('uses the app threshold of 5', () => {
    expect(LOW_STOCK_THRESHOLD).toBe(5);
  });
  it.each([1, 3, 5])('shows the shared message for %i available items', (quantity) => {
    const expected = quantity === 1 ? 'Hurry! Only 1 item left' : 'Selling fast! Only ' + quantity + ' items left';
    expect(getLowStockMessage({ quantity })).toBe(expected);
    expect(getProductStockDisplay({ quantity }).label).toBe(expected);
  });
  it.each([6, 10])('shows normal in-stock status for %i available items', (quantity) => {
    expect(getLowStockMessage({ quantity })).toBe('');
    expect(getProductStockDisplay({ quantity })).toMatchObject({ tone: 'in_stock', label: 'In stock' });
  });
  it('does not show a low-stock message for unavailable products', () => {
    expect(getLowStockMessage({ quantity: 0 })).toBe('');
    expect(getProductStockDisplay({ quantity: 0 }).label).toBe('Out of stock');
    expect(getLowStockMessage({ quantity: 3, out_of_stock: true })).toBe('');
    expect(getLowStockMessage({})).toBe('');
    expect(getLowStockMessage(null)).toBe('');
  });
});
