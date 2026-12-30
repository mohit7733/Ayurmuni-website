import { describe, expect, it } from 'vitest';
import {
  SITEMAP_STATIC_PATHS,
  buildLiveSitemapXml,
  buildSitemapXml,
  isSitemapPath,
} from '../src/site/sitemap.js';

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('sitemap', () => {
  it('recognizes the sitemap URL', () => {
    expect(isSitemapPath('/sitemap.xml')).toBe(true);
    expect(isSitemapPath('/sitemap.xml?x=1')).toBe(true);
    expect(isSitemapPath('/products')).toBe(false);
  });

  it('lists main pages and current ID links, and omits private or empty pages', () => {
    const xml = buildSitemapXml(
      [
        ...SITEMAP_STATIC_PATHS,
        '/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe',
        '/medicines/629e584b-34fa-461b-abd4-d50c275aebe6',
        '/consult/doctors/cd723778-e1ed-4a10-9101-f4cdfcf48348',
        '/login',
        '/cart',
        '/profile',
        '/profile/orders',
        '/diet/weekly',
      ],
      'https://www.ayurmuni.com',
    );

    expect(xml).toContain('<loc>https://www.ayurmuni.com/</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/products</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/medicines</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/consult/doctors</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/profile/faq</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/profile/legal-policies</loc>');
    expect(xml).toContain(
      '<loc>https://www.ayurmuni.com/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe</loc>',
    );
    expect(xml).toContain(
      '<loc>https://www.ayurmuni.com/medicines/629e584b-34fa-461b-abd4-d50c275aebe6</loc>',
    );
    expect(xml).toContain(
      '<loc>https://www.ayurmuni.com/consult/doctors/cd723778-e1ed-4a10-9101-f4cdfcf48348</loc>',
    );
    expect(xml).not.toContain('/login');
    expect(xml).not.toContain('/cart');
    expect(xml).not.toContain('<loc>https://www.ayurmuni.com/profile</loc>');
    expect(xml).not.toContain('/profile/orders');
    expect(xml).not.toContain('/diet');
    expect(xml).not.toContain('/products/triphala');
  });

  it('loads products, medicines, and doctors from the catalog', async () => {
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
                variant_id: 'prod-1',
                product_id: 'p1',
                product_name: 'Triphala Powder',
                item_type: 'product',
              },
            ],
          },
        });
      }
      if (href.includes('service_category_id=med-cat')) {
        return jsonResponse({
          data: {
            next: null,
            results: [
              {
                variant_id: 'med-1',
                product_id: 'm1',
                product_name: 'Aloe Gel',
                item_type: 'medicine',
              },
            ],
          },
        });
      }
      if (href.includes('variant_id=prod-1')) {
        return jsonResponse({
          success: true,
          data: {
            id: 'p1',
            name: 'Triphala Powder',
            item_type: 'product',
            variants: [{ id: 'prod-1', size: '100', weightage: 'g' }],
          },
        });
      }
      if (href.includes('variant_id=med-1')) {
        return jsonResponse({
          success: true,
          data: {
            id: 'm1',
            name: 'Aloe Gel',
            item_type: 'medicine',
            variants: [{ id: 'med-1', size: '150', weightage: 'g' }],
          },
        });
      }
      if (href.includes('customers/doctors/')) {
        return jsonResponse({
          data: {
            next: null,
            results: [
              { id: 'doc-1', approval_status: 'approved' },
              { id: 'doc-2', approval_status: 'pending' },
            ],
          },
        });
      }
      if (href.includes('patients/diet-plans/')) {
        return jsonResponse({
          success: true,
          data: [{ id: 'diet-1', name: 'Kapha Plan' }],
        });
      }
      if (href.includes('yoga/sessions/')) {
        return jsonResponse({
          success: true,
          data: [{ id: 'yoga-1', title: 'Morning flow' }],
        });
      }
      return jsonResponse({}, 404);
    };

    const xml = await buildLiveSitemapXml({
      origin: 'https://ayurmuni.com',
      apiBase: 'https://api.example/',
      fetchImpl,
    });

    expect(xml).toContain('<loc>https://www.ayurmuni.com/products/triphala-powder-100g</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/medicines/aloe-gel-150g</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/consult/doctors/doc-1</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/diet</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/yoga</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/profile/faq</loc>');
    expect(xml).not.toContain('doc-2');
  });

  it('leaves the Diet page out while the catalog is empty', async () => {
    const xml = await buildLiveSitemapXml({
      origin: 'https://www.ayurmuni.com',
      apiBase: 'https://api.example/',
      fetchImpl: async (url) => {
        if (String(url).includes('patients/diet-plans/')) {
          return jsonResponse({ success: true, data: [] });
        }
        return jsonResponse({}, 404);
      },
    });
    expect(xml).toContain('<loc>https://www.ayurmuni.com/about</loc>');
    expect(xml).not.toContain('/diet');
  });

  it('leaves the Yoga page out while the catalog is empty', async () => {
    const xml = await buildLiveSitemapXml({
      origin: 'https://www.ayurmuni.com',
      apiBase: 'https://api.example/',
      fetchImpl: async (url) => {
        if (String(url).includes('yoga/sessions/')) {
          return jsonResponse({ success: true, data: [] });
        }
        return jsonResponse({}, 404);
      },
    });
    expect(xml).toContain('<loc>https://www.ayurmuni.com/about</loc>');
    expect(xml).not.toContain('/yoga');
  });

  it('still returns the main pages when the catalog is unavailable', async () => {
    const xml = await buildLiveSitemapXml({
      origin: 'https://www.ayurmuni.com',
      apiBase: 'https://api.example/',
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });
    expect(xml).toContain('<loc>https://www.ayurmuni.com/about</loc>');
    expect(xml).toContain('<loc>https://www.ayurmuni.com/profile/faq</loc>');
    expect(xml).not.toContain('/products/');
    expect(xml).not.toContain('/diet');
    expect(xml).not.toContain('/yoga');
  });
});
