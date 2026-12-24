import { describe, expect, it } from 'vitest';
import { parseDotenv } from '../vite/readLiveEnv.js';
import { normalizeApiBase } from '../src/config/apiBase.js';

describe('readLiveEnv', () => {
  it('parses .env lines', () => {
    expect(parseDotenv('VITE_API_BASE=https://a.example\n# c\nFOO=bar')).toEqual({
      VITE_API_BASE: 'https://a.example',
      FOO: 'bar',
    });
  });

  it('normalizes api base trailing slash', () => {
    expect(normalizeApiBase('https://x.com')).toBe('https://x.com/');
  });
});