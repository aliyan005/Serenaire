import { describe, expect, it } from 'vitest';
import { isValidHttpUrl } from './env';

describe('Public Environment URL Validation', () => {
  it('accepts valid http and https URLs', () => {
    expect(isValidHttpUrl('https://cntevqskwfabtebecwvc.supabase.co')).toBe(true);
    expect(isValidHttpUrl('http://localhost:3000')).toBe(true);
  });

  it('rejects empty, placeholder, or non-http values', () => {
    expect(isValidHttpUrl('')).toBe(false);
    expect(isValidHttpUrl('your-supabase-url')).toBe(false);
    expect(isValidHttpUrl('ftp://example.com')).toBe(false);
  });
});
