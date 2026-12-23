import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkSpam, DEFAULT_SPAM_CONFIG } from '../../src/moderation/spam.js';

interface Sample {
  text: string;
  reason?: string;
  recentTexts?: string[];
  recentMinutesAgo?: number[];
}

const samples = JSON.parse(readFileSync('tests/fixtures/spam/samples.json', 'utf8')) as {
  spam: Sample[];
  normal: Sample[];
};

const NOW = new Date('2026-12-23T12:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

function recentFor(sample: Sample) {
  const times = sample.recentMinutesAgo ?? sample.recentTexts?.map(() => 5) ?? [];
  return times.map((m, i) => ({
    text: sample.recentTexts?.[i] ?? `earlier post ${i}`,
    createdAt: minutesAgo(m),
  }));
}

describe('A17: spam checker fixture set', () => {
  it.each(samples.spam.map((s) => [s.text, s] as const))('flags spam: %s', (_t, sample) => {
    const result = checkSpam(sample.text, recentFor(sample), { now: () => NOW });
    expect(result.likelySpam).toBe(true);
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it.each(samples.normal.map((s) => [s.text, s] as const))(
    'passes normal text: %s',
    (_t, sample) => {
      const result = checkSpam(sample.text, recentFor(sample), { now: () => NOW });
      expect(result).toEqual({ likelySpam: false, reasons: [] });
    },
  );
});

describe('spam rules', () => {
  const check = (text: string, recent: { text: string; createdAt: Date }[] = []) =>
    checkSpam(text, recent, { now: () => NOW });

  it('explains each rule that fired', () => {
    expect(check('casino http://a.x http://b.x http://c.x').reasons).toEqual([
      'Too many links (3; the limit is 2).',
      'Contains a blocked phrase: "casino".',
    ]);
    expect(check('wow!!!!!!!!!!').reasons).toEqual(['Contains heavily repeated text.']);
    expect(check('Hello', [{ text: ' hello ', createdAt: minutesAgo(30) }]).reasons).toEqual([
      'Repeats one of your recent posts.',
    ]);
    expect(
      check(
        'Hi',
        [1, 2, 3, 4, 5].map((m) => ({ text: `p${m}`, createdAt: minutesAgo(m) })),
      ).reasons,
    ).toEqual(['Posting too often (6 posts in 10 minutes; the limit is 5).']);
  });

  it('allows exactly the limits', () => {
    expect(check('http://a.x http://b.x').likelySpam).toBe(false);
    expect(check('a'.repeat(9)).likelySpam).toBe(false);
    expect(check('go go go go').likelySpam).toBe(false);
    expect(
      check(
        'Hi',
        [1, 2, 3, 4].map((m) => ({ text: `p${m}`, createdAt: minutesAgo(m) })),
      ).likelySpam,
    ).toBe(false);
  });

  it('matches blocked phrases as whole words only', () => {
    expect(check('Casimir and Casinova').likelySpam).toBe(false);
    expect(check('casinos everywhere').likelySpam).toBe(false);
    expect(check('Casino.').likelySpam).toBe(true);
  });

  it('uses the clock it is given for the rate rule', () => {
    const recent = [1, 2, 3, 4, 5].map((m) => ({ text: `p${m}`, createdAt: minutesAgo(m) }));
    const later = () => new Date(NOW.getTime() + 60 * 60_000);
    expect(checkSpam('Hi', recent, { now: () => NOW }).likelySpam).toBe(true);
    expect(checkSpam('Hi', recent, { now: later }).likelySpam).toBe(false);
  });

  it('accepts a custom configuration', () => {
    const config = { ...DEFAULT_SPAM_CONFIG, maxLinks: 0, blockedPhrases: ['tuna'] };
    expect(checkSpam('see http://a.x', [], { now: () => NOW, config }).likelySpam).toBe(true);
    expect(checkSpam('I love tuna', [], { now: () => NOW, config }).likelySpam).toBe(true);
    expect(checkSpam('casino', [], { now: () => NOW, config }).likelySpam).toBe(false);
  });
});
