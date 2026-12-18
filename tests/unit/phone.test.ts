import { describe, expect, it } from 'vitest';
import { maskPhone, phoneSchema } from '../../src/utils/phone.js';

describe('phoneSchema', () => {
  it.each(['01712345678', '+8801712345678', '8801712345678', '01712-345 678', '০১৭১২৩৪৫৬৭৮'])(
    'normalises %s',
    (input) => {
      expect(phoneSchema.parse(input)).toBe('+8801712345678');
    },
  );

  it.each(['', '0171234567', '017123456789', '01212345678', '+919876543210', '01712345678x'])(
    'rejects %s',
    (input) => {
      expect(phoneSchema.safeParse(input).success).toBe(false);
    },
  );
});

it('masks the middle of a phone number', () => {
  expect(maskPhone('+8801712345678')).toBe('017*****678');
});
