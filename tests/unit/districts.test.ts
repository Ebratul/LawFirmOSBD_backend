import { expect, it } from 'vitest';
import { DISTRICTS, DIVISIONS } from '../../src/config/districts.js';

it('has 64 different districts in 8 divisions', () => {
  expect(Object.keys(DIVISIONS)).toHaveLength(8);
  expect(new Set(DISTRICTS).size).toBe(64);
});
