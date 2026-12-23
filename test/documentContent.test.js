import { describe, expect, it } from 'vitest';
import {
  catalogDocument,
  doctorDocument,
  injectDocumentContent,
  injectLiveDocumentContent,
} from '../src/site/documentContent.js';

const shell = `<!doctype html>
<html>
  <head>
    <meta name="description" content="Old description" />
    <title>Ayurmuni — Ayurveda consultations, medicines &amp; wellness</title>
  </head>
  <body>
    <noscript>Ayurmuni needs JavaScript enabled to run. Please enable it in your browser settings.</noscript>
    <div id="root"></div>
  </body>
</html>`;

describe('server HTML content', () => {
  it('writes the product name, price, and description into the first HTML', () => {
    const doc = catalogDocument(
      {
        success: true,
        data: {
          name: 'Tridosha Balance Triphala Powder',
          brand_name: 'Badyanath',
          short_description: 'Authentic Triphala churna for daily detox and digestive balance.',
          variants: [
            {
              id: '0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe',
              size: '100',
              weightage: 'g',
              physical_state: 'powder',
              selling_price: '549.00',
            },
          ],
        },
      },
      '0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe',
    );
    const html = injectDocumentContent(shell, doc);
    expect(html).toContain(
      '<title>Tridosha Balance Triphala Powder 100 g | Badyanath | Ayurmuni</title>',
    );
    expect(html).toContain('Authentic Triphala churna for daily detox and digestive balance.');
    expect(html).toContain('₹549');
    expect(html).toContain('<h1>Tridosha Balance Triphala Powder 100 g powder</h1>');
    expect(html).not.toContain('Ayurmuni needs JavaScript enabled to run');
  });

  it('writes the doctor name and bio into the first HTML', async () => {
    const html = await injectLiveDocumentContent(shell, '/consult/doctors/doc-1', {
      apiBase: 'https://api.example/',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            id: 'doc-1',
            full_name: 'Dr. CKk Khanna',
            qualification: 'BAMS',
            bio: 'Physician with over a decade of experience.',
          },
        }),
      }),
    });
    expect(html).toContain('Dr. CKk Khanna');
    expect(html).toContain('Physician with over a decade of experience.');
    expect(html).toContain('<h1>Dr. CKk Khanna</h1>');
  });

  it('adds breadcrumb schema on inner pages without changing the visible shell text', async () => {
    const html = await injectLiveDocumentContent(shell, '/about', {
      origin: 'https://www.ayurmuni.com',
      fetchImpl: async () => {
        throw new Error('should not fetch');
      },
    });
    expect(html).toContain('BreadcrumbList');
    expect(html).toContain('https://www.ayurmuni.com/about');
    expect(html).toContain('How Ayurmuni makes personalised Ayurveda easy to access and trust.');
    expect(html).toContain('<title>About Ayurmuni</title>');
    expect(html).toContain('<div id="root"></div>');
  });

  it('writes the listed title for a main page into the first HTML', async () => {
    const html = await injectLiveDocumentContent(shell, '/products', {
      origin: 'https://www.ayurmuni.com',
      fetchImpl: async () => {
        throw new Error('should not fetch');
      },
    });
    expect(html).toContain('<title>Ayurvedic Skincare &amp; Haircare Products | Ayurmuni</title>');
  });

  it('writes the home meta description into the first HTML', async () => {
    const html = await injectLiveDocumentContent(shell, '/', {
      origin: 'https://www.ayurmuni.com',
      fetchImpl: async () => {
        throw new Error('should not fetch');
      },
    });
    expect(html).toContain(
      'Consult Ayurveda doctors online, order certified Ayurvedic medicines and get care personalised to your Prakriti.',
    );
    expect(html).toContain('property="og:image" content="https://www.ayurmuni.com/images/og-share.png"');
    expect(html).toContain('property="og:url" content="https://www.ayurmuni.com/"');
    expect(html).not.toContain('Old description');
  });

  it('uses the product name, short description, and photo in the share tags', async () => {
    const html = await injectLiveDocumentContent(shell, '/products/v1', {
      origin: 'https://www.ayurmuni.com',
      body: {
        success: true,
        data: {
          name: 'Tridosha Balance Triphala Powder',
          short_description: 'Authentic Triphala churna for daily detox and digestive balance.',
          variants: [
            {
              id: 'v1',
              selling_price: '549.00',
              cover_image: { media_url: 'https://cdn.example/triphala.png', media_type: 'image' },
            },
          ],
        },
      },
    });
    expect(html).toContain('property="og:title" content="Tridosha Balance Triphala Powder"');
    expect(html).toContain(
      'property="og:description" content="Authentic Triphala churna for daily detox and digestive balance."',
    );
    expect(html).toContain('property="og:image" content="https://cdn.example/triphala.png"');
    expect(html).toContain('property="og:url" content="https://www.ayurmuni.com/products/v1"');
  });

  it('does not add breadcrumb schema on the sign-in page', async () => {
    const html = await injectLiveDocumentContent(shell, '/login', {
      origin: 'https://www.ayurmuni.com',
      fetchImpl: async () => {
        throw new Error('should not fetch');
      },
    });
    expect(html).not.toContain('BreadcrumbList');
  });

  it('builds a doctor document from the profile fields', () => {
    expect(
      doctorDocument({
        full_name: 'Neil Rasal',
        qualification: 'BAMS',
        bio: 'Kayachikitsa specialist.',
      }),
    ).toMatchObject({
      heading: 'Dr. Neil Rasal',
      title: 'Dr. Neil Rasal, BAMS | Ayurmuni',
    });
  });
});
