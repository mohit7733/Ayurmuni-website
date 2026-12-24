import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classifySpaPath } from '../src/site/spaRoutes.js';
import {
  isRemovedCatalogVariant,
  resolveDocumentStatus,
} from '../src/site/httpStatus.js';

const samplePath = (routePath) =>
  routePath
    .replace(/\/+$/, '')
    .replace(/:([A-Za-z0-9_]+)/g, 'sample-$1') || '/';

describe('missing pages and products return 404', () => {
  it('treats unknown URLs as missing pages', async () => {
    expect(classifySpaPath('/this-page-does-not-exist-xyz')).toEqual({ kind: 'missing' });
    await expect(resolveDocumentStatus('/this-page-does-not-exist-xyz')).resolves.toMatchObject({
      status: 404,
      kind: 'missing',
    });
  });

  it('keeps real app routes on 200', async () => {
    for (const path of ['/', '/home', '/products', '/products/top', '/medicines', '/about', '/app/privacy-policy/']) {
      expect(classifySpaPath(path).kind).toBe('spa');
      await expect(resolveDocumentStatus(path)).resolves.toMatchObject({ status: 200 });
    }
  });

  it('redirects the old Prakriti URL to /assessment-prakriti', async () => {
    expect(classifySpaPath('/patient-faq').kind).toBe('spa');
    await expect(resolveDocumentStatus('/patient-faq')).resolves.toMatchObject({
      status: 301,
      location: '/assessment-prakriti',
    });
    await expect(resolveDocumentStatus('/patient-faq/')).resolves.toMatchObject({
      status: 301,
      location: '/assessment-prakriti',
    });
  });

  it('classifies product and medicine detail URLs for a catalog lookup', () => {
    expect(classifySpaPath('/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe')).toEqual({
      kind: 'product',
      variantId: '0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe',
    });
    expect(classifySpaPath('/medicines/this-medicine-does-not-exist-xyz')).toEqual({
      kind: 'product',
      variantId: 'this-medicine-does-not-exist-xyz',
    });
    expect(classifySpaPath('/product/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe')).toEqual({
      kind: 'product',
      variantId: '0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe',
    });
  });

  it('marks invalid, missing, and unpublished catalog variants as removed', () => {
    expect(isRemovedCatalogVariant(400, { success: false, message: 'Invalid variant id' }, 'nope')).toBe(true);
    expect(
      isRemovedCatalogVariant(
        404,
        { success: false, error: { code: 'not_found', message: 'Resource not found.' } },
        '00000000-0000-4000-8000-000000000000',
      ),
    ).toBe(true);
    expect(
      isRemovedCatalogVariant(
        200,
        {
          success: true,
          data: {
            id: 'p1',
            name: 'Gone',
            is_deleted: true,
            variants: [{ id: 'v1', status: 'active' }],
          },
        },
        'v1',
      ),
    ).toBe(true);
    expect(
      isRemovedCatalogVariant(
        200,
        {
          success: true,
          data: {
            id: 'p1',
            name: 'Live',
            is_active: true,
            variants: [{ id: 'v1', status: 'active', is_deleted: false }],
          },
        },
        'v1',
      ),
    ).toBe(false);
    expect(isRemovedCatalogVariant(503, { success: false }, 'v1')).toBe(false);
  });

  it('returns 404 when the catalog lookup says the product is gone', async () => {
    const fetchImpl = async () => ({
      status: 404,
      json: async () => ({ success: false, error: { message: 'Resource not found.' } }),
    });
    await expect(
      resolveDocumentStatus('/products/removed-item', { fetchImpl }),
    ).resolves.toMatchObject({ status: 404, kind: 'product' });
  });

  it('covers every route declared in App.jsx', () => {
    const src = readFileSync('src/App.jsx', 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    const paths = [...src.matchAll(/path="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((path) => path !== '*');
    expect(paths.length).toBeGreaterThan(40);
    for (const path of paths) {
      const classified = classifySpaPath(samplePath(path));
      expect(classified.kind, path).not.toBe('missing');
    }
  });
});
