import { codePointLength, POST_MAX_LENGTH } from '@odin/shared';
import { classNames } from '@/shared/utils/classNames';

/** The counter turns amber when this few characters are left. */
const COUNTER_WARNING_AT = 20;

function counterLabel(remaining: number): string {
  return remaining < 0 ? `${-remaining} characters over` : `${remaining} characters left`;
}

function counterClasses(remaining: number): string {
  if (remaining < 0) return 'font-semibold text-danger';
  if (remaining <= COUNTER_WARNING_AT) return 'text-warning';
  return 'text-ink-muted';
}

export interface CharacterCounterProps {
  /** The post's text as typed; it is measured as the API does: trimmed, in code points. */
  content: string;
  /** The id of the spoken count, for the text box's `aria-describedby`. */
  id: string;
}

/** How many characters a post's text has left (spec section 11), negative when over. */
export function CharacterCounter({ content, id }: CharacterCounterProps) {
  const remaining = POST_MAX_LENGTH - codePointLength(content.trim());
  return (
    <span className={classNames('text-sm tabular-nums', counterClasses(remaining))}>
      <span aria-hidden="true">{remaining}</span>
      <span id={id} className="sr-only">
        {counterLabel(remaining)}
      </span>
    </span>
  );
}
