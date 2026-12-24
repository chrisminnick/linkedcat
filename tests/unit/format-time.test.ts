import { describe, expect, it } from 'vitest';
import { timeAgo } from '../../src/format-time.js';

const now = new Date('2026-12-24T15:00:00Z');
const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const HOUR = 60;
const DAY = 24 * HOUR;

describe('timeAgo', () => {
  it.each([
    [0, 'Just now'],
    [-5, 'Just now'],
    [1, '1 minute ago'],
    [59, '59 minutes ago'],
    [HOUR, '1 hour ago'],
    [2 * HOUR + 30, '2 hours ago'],
    [DAY - 1, '23 hours ago'],
    [DAY, 'Yesterday'],
    [2 * DAY, '2 days ago'],
    [6 * DAY, '6 days ago'],
    [7 * DAY, 'Dec 17, 2026'],
  ])('%i minutes earlier is "%s"', (minutes, expected) => {
    expect(timeAgo(before(minutes), now)).toBe(expected);
  });
});
