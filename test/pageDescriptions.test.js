import { describe, expect, it } from 'vitest';
import { pageDescription } from '../src/site/pageDescriptions.js';

describe('page descriptions', () => {
  it('gives each main page its own description', () => {
    expect(pageDescription('/')).toContain('Prakriti');
    expect(pageDescription('/home')).toBe(pageDescription('/'));
    expect(pageDescription('/products')).toContain('face washes');
    expect(pageDescription('/products/category')).toBe(pageDescription('/products'));
    expect(pageDescription('/medicines')).toContain('Baidyanath');
    expect(pageDescription('/consult')).toContain('₹999');
    expect(pageDescription('/consult/doctors')).toContain('qualifications');
    expect(pageDescription('/assessment-prakriti')).toContain('Vata');
    expect(pageDescription('/packages')).toContain('Care plans');
    expect(pageDescription('/yoga')).toContain('yoga videos');
    expect(pageDescription('/about')).toContain('personalised Ayurveda');
    expect(pageDescription('/contact')).toContain('Mon–Sat');
  });

  it('leaves product pages for the short line on the page', () => {
    expect(pageDescription('/products/0e2419e7-e8e9-4a4f-bc60-7d8e6447f0fe')).toBe('');
  });
});
