import { describe, expect, it } from 'vitest';
import { validateCatName, validateProfile } from '../../src/profiles/validation.js';
import { US_STATES } from '../../src/profiles/us-states.js';

describe('US_STATES', () => {
  it('lists the 50 states plus DC with unique codes', () => {
    expect(US_STATES).toHaveLength(51);
    expect(new Set(US_STATES.map((s) => s.code)).size).toBe(51);
    expect(US_STATES.find((s) => s.code === 'CA')?.name).toBe('California');
  });
});

describe('validateProfile', () => {
  it('accepts a name with a location, trimming and collapsing spaces', () => {
    expect(
      validateProfile({ displayName: '  Tom  ', state: 'CA', city: '  San   Diego ' }),
    ).toEqual({
      ok: true,
      value: { displayName: 'Tom', state: 'CA', city: 'San Diego' },
    });
  });

  it('accepts a name with no location (N3)', () => {
    expect(validateProfile({ displayName: 'Tom', state: '', city: '  ' })).toEqual({
      ok: true,
      value: { displayName: 'Tom', state: null, city: null },
    });
  });

  it.each([
    [
      'blank name',
      { displayName: ' ', state: '', city: '' },
      'displayName',
      'Enter your owner name.',
    ],
    [
      'long name',
      { displayName: 'x'.repeat(51), state: '', city: '' },
      'displayName',
      'Owner name must be 50 characters or fewer.',
    ],
    [
      'unknown state',
      { displayName: 'Tom', state: 'ZZ', city: 'Nowhere' },
      'state',
      'Choose a state from the list.',
    ],
    [
      'city without state',
      { displayName: 'Tom', state: '', city: 'Austin' },
      'state',
      'Choose a state for your city.',
    ],
    [
      'state without city',
      { displayName: 'Tom', state: 'TX', city: '' },
      'city',
      'Enter a city for your state.',
    ],
    [
      'long city',
      { displayName: 'Tom', state: 'TX', city: 'x'.repeat(101) },
      'city',
      'City must be 100 characters or fewer.',
    ],
  ])('rejects %s with an explanation', (_label, input, field, message) => {
    const result = validateProfile(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field as keyof typeof result.errors]).toContain(message);
  });
});

describe('validateCatName', () => {
  it('trims and accepts a name', () => {
    expect(validateCatName('  Whiskers ')).toEqual({ ok: true, value: 'Whiskers' });
  });
  it.each([
    ['', "Enter your cat's name."],
    ['   ', "Enter your cat's name."],
    ['x'.repeat(51), 'Cat name must be 50 characters or fewer.'],
  ])('rejects %j', (name, message) => {
    expect(validateCatName(name)).toEqual({ ok: false, error: message });
  });
});
