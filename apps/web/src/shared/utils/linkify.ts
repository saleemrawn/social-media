export type TextSegment =
  | { readonly type: 'text'; readonly value: string }
  | { readonly type: 'link'; readonly value: string };

/** Only http(s), so a link can never be `javascript:` or another scheme (spec section 12). */
const URL_PATTERN = /https?:\/\/[^\s<>"]+/gi;
/** A scheme followed by at least one host character. */
const HAS_HOST = /^https?:\/\/[^/?#.]/i;
/** Sentence punctuation that more likely ends the sentence than the URL. */
const TRAILING_PUNCTUATION = new Set(['.', ',', '!', '?', ':', ';', "'", '"']);

function count(value: string, char: string): number {
  return value.split(char).length - 1;
}

/** Drops trailing punctuation, and a `)` the URL never opened, as in "(see https://x.org)". */
function trimTrailing(url: string): string {
  // A match always starts with "http", so it never trims down to nothing.
  const last = url.at(-1) ?? '';
  const isUnbalancedParen = last === ')' && count(url, ')') > count(url, '(');
  if (!TRAILING_PUNCTUATION.has(last) && !isUnbalancedParen) return url;
  return trimTrailing(url.slice(0, -1));
}

function textSegment(value: string): readonly TextSegment[] {
  return value === '' ? [] : [{ type: 'text', value }];
}

/**
 * Splits post content into plain text and http(s) URLs, so the UI can auto-link URLs while
 * rendering everything else as plain text (spec section 12).
 */
export function splitLinks(text: string): readonly TextSegment[] {
  const { segments, end } = [...text.matchAll(URL_PATTERN)].reduce<{
    segments: readonly TextSegment[];
    end: number;
  }>(
    (state, match) => {
      const url = trimTrailing(match[0]);
      if (!HAS_HOST.test(url)) return state;
      return {
        segments: [
          ...state.segments,
          ...textSegment(text.slice(state.end, match.index)),
          { type: 'link', value: url },
        ],
        end: match.index + url.length,
      };
    },
    { segments: [], end: 0 },
  );
  return [...segments, ...textSegment(text.slice(end))];
}
