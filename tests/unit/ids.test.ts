import { describe, expect, it } from 'vitest';
import { parseId } from '../../src/ids.js';
import { pageNumber } from '../../src/routes/params.js';

describe('parseId', () => {
  it('accepts ids up to the largest the database can hold', () => {
    expect(parseId('1')).toBe(1);
    expect(parseId('2147483647')).toBe(2147483647);
  });

  it.each([undefined, '', '0', '-1', '1.5', 'abc', '2147483648', '9'.repeat(400)])(
    'rejects %s',
    (value) => {
      expect(parseId(value)).toBeNull();
    },
  );
});

describe('pageNumber', () => {
  it('caps absurd pages', () => {
    expect(pageNumber('3')).toBe(3);
    expect(pageNumber('2147483647')).toBe(100_000);
    expect(pageNumber('x')).toBe(1);
  });
});
