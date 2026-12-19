import { describe, expect, it } from 'vitest';
import { smsParts } from '../../src/utils/sms.js';

describe('smsParts', () => {
  it.each([
    ['a'.repeat(160), 1],
    ['a'.repeat(161), 2],
    ['a'.repeat(306), 2],
    ['a'.repeat(307), 3],
    ['ক'.repeat(70), 1],
    ['ক'.repeat(71), 2],
    ['ক'.repeat(134), 2],
    ['ক'.repeat(135), 3],
    [`${'a'.repeat(70)}ক`, 2],
    ['Come on 12/01 at 5 pm.\n- Rahman & Co', 1],
    ['৳'.repeat(71), 2],
  ])('counts %#', (text, parts) => {
    expect(smsParts(text)).toBe(parts);
  });
});
