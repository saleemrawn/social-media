import { splitLinks } from '@/shared/utils/linkify';

const LINK_CLASSES =
  'text-sky-700 underline-offset-2 hover:underline dark:text-sky-400 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600';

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
