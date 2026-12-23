import { describe, expect, it } from 'vitest';
import {
  breadcrumbTrail,
  buildStructuredData,
  injectStructuredData,
  showsBreadcrumb,
} from '../src/site/structuredData.js';

describe('structured data', () => {
  it('adds store and website schema on home', async () => {
    const data = await buildStructuredData('/', { origin: 'https://www.ayurmuni.com' });
    const types = data['@graph'].map((item) => item['@type']);
    expect(types).toContain('OnlineStore');
    expect(types).toContain('WebSite');
    expect(JSON.stringify(data)).toContain('support@ayurmuni.com');
    expect(JSON.stringify(data)).toContain('/policies/return-policy');
    expect(JSON.stringify(data)).not.toContain('AggregateRating');
  });

  it('adds product offer details from the catalog', async () => {
    const data = await buildStructuredData('/products/v1', {
      origin: 'https://www.ayurmuni.com',
      body: {
        success: true,
        data: {
          name: 'Tridosha Balance Triphala Powder',
          brand_name: 'Badyanath',
          short_description: 'Authentic Triphala churna.',
          variants: [
            {
              id: 'v1',
              selling_price: '549.00',
              quantity: 8,
              out_of_stock: false,
              is_returnable: false,
              is_free_shipping: true,
              avg_rating: '4.0',
              total_reviews: 1,
              cover_image: { media_url: 'https://cdn.example/triphala.png', media_type: 'image' },
            },
          ],
        },
      },
    });
    const product = data['@graph'].find((item) => item['@type'] === 'Product');
    expect(product.name).toBe('Tridosha Balance Triphala Powder');
    expect(product.brand.name).toBe('Badyanath');
    expect(product.offers.priceCurrency).toBe('INR');
    expect(product.offers.price).toBe('549');
    expect(product.offers.availability).toBe('https://schema.org/InStock');
    expect(product.aggregateRating.reviewCount).toBe('1');
    expect(data['@graph'].some((item) => item['@type'] === 'BreadcrumbList')).toBe(true);
  });

  it('omits ratings when there are no reviews', async () => {
    const data = await buildStructuredData('/medicines/m1', {
      origin: 'https://www.ayurmuni.com',
      body: {
        success: true,
        data: {
          name: 'Aloe Gel',
          variants: [{ id: 'm1', selling_price: '399', quantity: 3, avg_rating: '0', total_reviews: 0 }],
        },
      },
    });
    const product = data['@graph'].find((item) => item['@type'] === 'Product');
    expect(product.aggregateRating).toBeUndefined();
  });

  it('adds doctor profile schema', async () => {
    const data = await buildStructuredData('/consult/doctors/doc-1', {
      origin: 'https://www.ayurmuni.com',
      apiBase: 'https://api.example/',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            id: 'doc-1',
            full_name: 'Dr. CKk Khanna',
            qualification: 'BAMS',
            profile_image: 'https://cdn.example/doctor.jpg',
          },
        }),
      }),
    });
    const page = data['@graph'].find((item) => item['@type'] === 'ProfilePage');
    expect(page.mainEntity['@type']).toBe('Person');
    expect(page.mainEntity.name).toBe('Dr. CKk Khanna');
    expect(page.mainEntity.jobTitle).toBe('Ayurveda doctor');
    expect(page.mainEntity.description).toBe('BAMS');
  });

  it('builds a visible breadcrumb trail', () => {
    expect(breadcrumbTrail('/products/v1', 'Triphala').map((item) => item.name)).toEqual([
      'Home',
      'Products',
      'Triphala',
    ]);
  });

  it('keeps sign-in pages free of breadcrumb schema', async () => {
    expect(showsBreadcrumb('/login')).toBe(false);
    expect(await buildStructuredData('/login', { origin: 'https://www.ayurmuni.com' })).toBeNull();
  });

  it('uses the request origin in local schema links', async () => {
    const data = await buildStructuredData('/', { origin: 'http://localhost:5173' });
    expect(data['@graph'][0].url).toBe('http://localhost:5173/');
  });

  it('injects one JSON-LD script into the document head', () => {
    const html = injectStructuredData('<html><head></head><body></body></html>', {
      '@context': 'https://schema.org',
      '@graph': [{ '@type': 'WebSite', name: 'Ayurmuni' }],
    });
    expect(html).toContain('application/ld+json');
    expect(html).toContain('Ayurmuni');
  });
});
