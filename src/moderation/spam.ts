/**
 * Decision D7: a basic, local, rule-based spam check for updates and listings.
 * Likely spam is held for an admin to review; it is never rejected outright,
 * so the rules can stay simple and lean towards letting text through.
 */

export interface SpamConfig {
  /** More links than this is likely spam. */
  maxLinks: number;
  /** Whole-word, case-insensitive phrases that mark text as likely spam. */
  blockedPhrases: string[];
  /** A single character repeated this many times in a row is likely spam. */
  maxCharRun: number;
  /** The same word this many times in a row is likely spam. */
  maxWordRun: number;
  /** Text identical to one of the author's posts within this window is likely spam. */
  duplicateWindowMinutes: number;
  /** More than maxPostsPerWindow posts within rateWindowMinutes is likely spam. */
  maxPostsPerWindow: number;
  rateWindowMinutes: number;
}

export const DEFAULT_SPAM_CONFIG: SpamConfig = {
  maxLinks: 2,
  blockedPhrases: [
    'casino',
    'viagra',
    'free money',
    'click here',
    'crypto giveaway',
    'work from home',
    'payday loan',
    'earn money fast',
  ],
  maxCharRun: 10,
  maxWordRun: 5,
  duplicateWindowMinutes: 24 * 60,
  maxPostsPerWindow: 5,
  rateWindowMinutes: 10,
};

export interface RecentPost {
  text: string;
  createdAt: Date;
}

export interface SpamResult {
  likelySpam: boolean;
  reasons: string[];
}

export interface SpamOptions {
  now?: () => Date;
  config?: SpamConfig;
}

const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;

const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function blockedPhraseIn(text: string, phrases: string[]): string | undefined {
  return phrases.find((phrase) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, 'iu').test(text),
  );
}

function hasRepeatedText(text: string, config: SpamConfig): boolean {
  let run = 1;
  const chars = [...text];
  for (let i = 1; i < chars.length; i++) {
    run = chars[i] === chars[i - 1] && chars[i]?.trim() ? run + 1 : 1;
    if (run >= config.maxCharRun) return true;
  }
  const words = text
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  run = 1;
  for (let i = 1; i < words.length; i++) {
    run = words[i] === words[i - 1] ? run + 1 : 1;
    if (run >= config.maxWordRun) return true;
  }
  return false;
}

/** Checks new text against the author's recent posts (any status). */
export function checkSpam(
  text: string,
  recent: RecentPost[],
  { now = () => new Date(), config = DEFAULT_SPAM_CONFIG }: SpamOptions = {},
): SpamResult {
  const reasons: string[] = [];
  const at = now().getTime();
  const within = (minutes: number) => (p: RecentPost) =>
    at - p.createdAt.getTime() <= minutes * 60_000 && p.createdAt.getTime() <= at;

  const links = text.match(LINK)?.length ?? 0;
  if (links > config.maxLinks) {
    reasons.push(`Too many links (${links}; the limit is ${config.maxLinks}).`);
  }

  const phrase = blockedPhraseIn(text, config.blockedPhrases);
  if (phrase) reasons.push(`Contains a blocked phrase: "${phrase}".`);

  if (hasRepeatedText(text, config)) reasons.push('Contains heavily repeated text.');

  const normalized = normalize(text);
  if (
    recent
      .filter(within(config.duplicateWindowMinutes))
      .some((p) => normalize(p.text) === normalized)
  ) {
    reasons.push('Repeats one of your recent posts.');
  }

  const inWindow = recent.filter(within(config.rateWindowMinutes)).length + 1;
  if (inWindow > config.maxPostsPerWindow) {
    reasons.push(
      `Posting too often (${inWindow} posts in ${config.rateWindowMinutes} minutes; ` +
        `the limit is ${config.maxPostsPerWindow}).`,
    );
  }

  return { likelySpam: reasons.length > 0, reasons };
}
