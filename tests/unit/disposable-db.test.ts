import { describe, expect, it } from 'vitest';
import { assertDisposableDatabase } from '../helpers/disposable-db.js';

describe('assertDisposableDatabase', () => {
  it.each([
    'postgresql://u:p@localhost:5432/linkedcat_test',
    'postgresql://u:p@127.0.0.1:5432/linkedcat_e2e',
    'postgresql://u:p@[::1]:5432/linkedcat_e2e',
  ])('allows %s', (url) => {
    expect(() => assertDisposableDatabase(url)).not.toThrow();
  });

  it.each([
    'postgresql://u:p@localhost:5432/linkedcat_dev',
    'postgresql://u:p@ep-x.us-west-2.aws.neon.tech/linkedcat_test',
    'postgresql://u:p@localhost:5432/linkedcat_test?host=ep-x.neon.tech',
    'postgresql://u:p@localhost:5432/linkedcat_test?hostaddr=203.0.113.5',
    'not a url',
  ])('refuses %s', (url) => {
    expect(() => assertDisposableDatabase(url)).toThrow('Refusing to wipe');
  });

  it('never prints the password', () => {
    expect(() => assertDisposableDatabase('postgresql://u:s3cret@example.com/x')).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining('s3cret') }) as Error,
    );
  });
});
