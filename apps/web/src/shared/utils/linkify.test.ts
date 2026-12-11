import { describe, expect, test } from 'vitest';
import { splitLinks } from './linkify';

const text = (value: string) => ({ type: 'text', value });
const link = (value: string) => ({ type: 'link', value });

describe('splitLinks', () => {
  test('returns plain text as one text segment', () => {
    expect(splitLinks('just words')).toEqual([text('just words')]);
  });

  test('returns nothing for an empty string', () => {
    expect(splitLinks('')).toEqual([]);
  });

  test('splits http and https URLs out of the surrounding text', () => {
    expect(splitLinks('see https://example.com/a?b=1#c and http://x.org now')).toEqual([
      text('see '),
      link('https://example.com/a?b=1#c'),
      text(' and '),
      link('http://x.org'),
      text(' now'),
    ]);
  });

  test('matches the scheme case-insensitively', () => {
    expect(splitLinks('HTTPS://Example.com')).toEqual([link('HTTPS://Example.com')]);
  });

  test('leaves trailing punctuation out of the link', () => {
    expect(splitLinks('go to https://example.com/path.')).toEqual([
      text('go to '),
      link('https://example.com/path'),
      text('.'),
    ]);
    expect(splitLinks('"https://example.com",')).toEqual([
      text('"'),
      link('https://example.com'),
      text('",'),
    ]);
  });

  test('leaves an unbalanced closing parenthesis out but keeps a balanced one', () => {
    expect(splitLinks('(https://example.com)')).toEqual([
      text('('),
      link('https://example.com'),
      text(')'),
    ]);
    expect(splitLinks('(https://en.wikipedia.org/wiki/Odin_(god))')).toEqual([
      text('('),
      link('https://en.wikipedia.org/wiki/Odin_(god)'),
      text(')'),
    ]);
  });

  test('ends a link at whitespace, including a newline', () => {
    expect(splitLinks('https://a.com\nnext')).toEqual([link('https://a.com'), text('\nnext')]);
  });

  test('never links other schemes', () => {
    expect(splitLinks('javascript:alert(1) ftp://x.org mailto:a@b.c')).toEqual([
      text('javascript:alert(1) ftp://x.org mailto:a@b.c'),
    ]);
  });

  test('leaves a scheme without a host as text', () => {
    expect(splitLinks('try https:// or https://.')).toEqual([text('try https:// or https://.')]);
  });
});
