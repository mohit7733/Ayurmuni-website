import { describe, expect, it } from 'vitest';
import { cartLineExceedsStock, getAddQtyBlockMessage } from '../src/product/stock';

const outOfStockLine = {
  _isOutOfStock: true,
  out_of_stock: true,
  stock: 0,
  quantity: 2,
};

describe('cart quantity stock gate', () => {
  it('blocks increasing or buying an out-of-stock cart line', () => {
    expect(getAddQtyBlockMessage(outOfStockLine, 3, { cartLine: true, currentQty: 2 })).toBe(
      'This product is not available',
    );
    expect(getAddQtyBlockMessage(outOfStockLine, 2, { cartLine: true })).toBe(
      'This product is not available',
    );
  });

  it('allows decreasing or removing an out-of-stock cart line', () => {
    expect(getAddQtyBlockMessage(outOfStockLine, 1, { cartLine: true, currentQty: 2 })).toBeNull();
    expect(getAddQtyBlockMessage(outOfStockLine, 0, { cartLine: true, currentQty: 1 })).toBeNull();
  });

  it('treats a prescribed quantity above live stock as unsellable', () => {
    const line = { quantity: 70, price: 949, available_quantity: 22, name: 'Keshavardhini Bhringraj Hair Oil' };
    expect(cartLineExceedsStock(line)).toBe(true);
    expect(getAddQtyBlockMessage(line, 70, { cartLine: true })).toBe('Only 22 items available.');
    expect(getAddQtyBlockMessage(line, 22, { cartLine: true, currentQty: 70 })).toBeNull();
  });

  it('allows stepping down when the cart already holds more than the stock', () => {
    const line = { quantity: 100, stock: 80, available_quantity: 80 };
    expect(getAddQtyBlockMessage(line, 99, { cartLine: true, currentQty: 100 })).toBeNull();
    expect(getAddQtyBlockMessage(line, 101, { cartLine: true, currentQty: 100 })).toBe(
      'Only 80 items available.',
    );
  });
});
