import { describe, expect, it } from 'vitest';
import { normalizeApiBase } from '../src/config/apiBase.js';

describe('apiBase', () => {
  it('normalizes api base trailing slash', () => {
    expect(normalizeApiBase('https://x.com')).toBe('https://x.com/');
  });
});
