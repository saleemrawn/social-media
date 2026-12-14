import { FOCUS_RING } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { splitLinks } from '@/shared/utils/linkify';

const LINK_CLASSES = classNames('text-accent underline-offset-2 hover:underline', FOCUS_RING);

/**
 * Post text as plain text (spec section 12): never HTML, line breaks kept, and http(s) URLs
 * auto-linked to open in a new tab without passing on the page or any ranking credit.
 */
export function PostContent({ content }: { content: string }) {
  return (
    <p className="break-words whitespace-pre-wrap">
      {splitLinks(content).map((segment, index) =>
        segment.type === 'link' ? (
          <a
            // Segments never move, so their position is a stable key.
            key={index}
            href={segment.value}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={LINK_CLASSES}
          >
            {segment.value}
          </a>
        ) : (
          segment.value
        ),
      )}
    </p>
  );
}
