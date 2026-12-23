import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detectImageType } from '../../src/profiles/image-type.js';

const fixture = (name: string) => readFileSync(`tests/fixtures/photos/${name}`);

describe('detectImageType', () => {
  it.each([
    ['cat.jpg', 'jpg'],
    ['cat.png', 'png'],
    ['cat.webp', 'webp'],
    ['really-a-png.jpg', 'png'],
  ])('detects %s from its bytes as %s', (name, type) => {
    expect(detectImageType(fixture(name))).toBe(type);
  });

  it.each([
    ['a text file named .png', fixture('not-an-image.png')],
    ['an empty file', Buffer.alloc(0)],
    ['a RIFF file that is not WebP', Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt ', 'latin1')],
    ['a GIF', Buffer.from('GIF89a\u0001\u0000\u0001\u0000', 'latin1')],
  ])('rejects %s', (_label, bytes) => {
    expect(detectImageType(bytes)).toBeNull();
  });
});
