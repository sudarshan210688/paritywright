import { describe, expect, it } from 'vitest';
import { isSensitiveField, maskValue, SECRET } from '../src/content/mask';

describe('mask', () => {
  it.each([
    [{ type: 'password' }],
    [{ autocomplete: 'current-password' }],
    [{ autocomplete: 'cc-number' }],
    [{ autocomplete: 'one-time-code' }],
    [{ name: 'api_key' }],
    [{ id: 'otp' }],
    [{ label: 'Card number' }],
    [{ name: 'cvv' }],
    [{ label: 'PIN' }],
  ])('treats %j as sensitive', (f) => {
    expect(isSensitiveField(f)).toBe(true);
    expect(maskValue(f, 'hunter2')).toBe(SECRET);
  });

  it.each([[{ type: 'email', name: 'email' }], [{ type: 'text', label: 'Search products' }], [{ name: 'spinner' }], [{ label: 'Shipping' }]])(
    'keeps %j as typed',
    (f) => {
      expect(isSensitiveField(f)).toBe(false);
      expect(maskValue(f, 'abc')).toBe('abc');
    },
  );
});
