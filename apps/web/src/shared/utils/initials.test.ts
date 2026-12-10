import { describe, expect, test } from 'vitest';
import { getInitials } from './initials';

describe('getInitials', () => {
  test('takes the first letter of the first two words, uppercased', () => {
    expect(getInitials('ada mary lovelace')).toBe('AM');
  });

  test('ignores surrounding and repeated whitespace', () => {
    expect(getInitials('  grace   hopper ')).toBe('GH');
  });

  test('keeps an emoji whole instead of splitting its surrogate pair', () => {
    expect(getInitials('🦊 fox')).toBe('🦊F');
  });

  test('returns an empty string for a blank name', () => {
    expect(getInitials('   ')).toBe('');
  });
});
