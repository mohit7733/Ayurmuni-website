import { describe, expect, it } from 'vitest';
import {
  buildCanonicalUrl,
  injectCanonicalIntoHtml,
  isHomeAliasPath,
} from '../src/site/canonical.js';

describe('canonical URLs', () => {
  it('builds a complete absolute URL for each page', () => {
    expect(buildCanonicalUrl({ origin: 'https://www.ayurmuni.com', pathname: '/' })).toBe(
      'https://www.ayurmuni.com/',
    );
    expect(buildCanonicalUrl({ origin: 'https://ayurmuni.com', pathname: '/about' })).toBe(
      'https://www.ayurmuni.com/about',
    );
    expect(
      buildCanonicalUrl({
        origin: 'https://www.ayurmuni.com',
        pathname: '/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe',
      }),
    ).toBe('https://www.ayurmuni.com/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe');
    expect(buildCanonicalUrl({ origin: 'http://localhost:5173', pathname: '/home' })).toBe(
      'http://localhost:5173/',
    );
  });

  it('points filter and search links at the main page', () => {
    expect(
      buildCanonicalUrl({
        origin: 'https://www.ayurmuni.com',
        pathname: '/search',
        search: '?q=triphala&mode=product',
      }),
    ).toBe('https://www.ayurmuni.com/search');
    expect(
      buildCanonicalUrl({
        origin: 'https://www.ayurmuni.com',
        pathname: '/products/category',
        search: '?mode=both&brand=abc&name=Brands',
      }),
    ).toBe('https://www.ayurmuni.com/products');
    expect(
      buildCanonicalUrl({
        origin: 'https://www.ayurmuni.com',
        pathname: '/medicines/category',
        search: '?mode=health&category=1',
      }),
    ).toBe('https://www.ayurmuni.com/medicines');
    expect(
      buildCanonicalUrl({
        origin: 'https://www.ayurmuni.com',
        pathname: '/medicines',
        search: '?concern=stress&name=Stress',
      }),
    ).toBe('https://www.ayurmuni.com/medicines');
    expect(
      buildCanonicalUrl({
        origin: 'https://www.ayurmuni.com',
        pathname: '/products/top',
      }),
    ).toBe('https://www.ayurmuni.com/products');
  });

  it('injects exactly one canonical tag', () => {
    const html = '<html><head><title>Ayurmuni</title></head><body></body></html>';
    const once = injectCanonicalIntoHtml(html, 'https://www.ayurmuni.com/about');
    const twice = injectCanonicalIntoHtml(once, 'https://www.ayurmuni.com/contact');
    expect(once.match(/rel="canonical"/g)).toHaveLength(1);
    expect(twice.match(/rel="canonical"/g)).toHaveLength(1);
    expect(twice).toContain('href="https://www.ayurmuni.com/contact"');
    expect(twice).not.toContain('href="https://www.ayurmuni.com/about"');
  });

  it('treats /home as the homepage alias', () => {
    expect(isHomeAliasPath('/home')).toBe(true);
    expect(isHomeAliasPath('/home/')).toBe(true);
    expect(isHomeAliasPath('/')).toBe(false);
  });

  it('points the old Prakriti URL at /assessment-prakriti', () => {
    expect(
      buildCanonicalUrl({ origin: 'https://www.ayurmuni.com', pathname: '/patient-faq' }),
    ).toBe('https://www.ayurmuni.com/assessment-prakriti');
  });
});
