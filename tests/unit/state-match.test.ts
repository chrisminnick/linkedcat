import { describe, expect, it } from 'vitest';
import { matchingStateCodes } from '../../src/profiles/search.js';

describe('matchingStateCodes', () => {
  it('matches a two-letter code exactly, in any case', () => {
    expect(matchingStateCodes('tx')).toContain('TX');
    expect(matchingStateCodes('OR')).toContain('OR');
  });

  it('does not match part of a code', () => {
    // "q" is in no state name, so only a code could match it.
    expect(matchingStateCodes('q')).toEqual([]);
  });

  it('matches part of a state name, in any case', () => {
    expect(matchingStateCodes('new mex')).toEqual(['NM']);
    expect(matchingStateCodes('CAROLINA').sort()).toEqual(['NC', 'SC']);
  });

  it('matches nothing for unrelated text', () => {
    expect(matchingStateCodes('zebra')).toEqual([]);
  });
});
