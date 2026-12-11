import { ArrowUp } from 'lucide-react';
import { Icon } from '@/shared/ui';
import { plural } from '@/shared/utils/plural';

const ICON_SIZE = 16;

interface NewPostsBannerProps {
  count: number;
  onShow: () => void;
}

/**
 * "N new posts" above the feed (spec section 11): sticks to the top of the column while the
 * feed scrolls, clear of the mobile top bar, and loads the newest posts on a click. The polite
 * live region is always there, so a screen reader hears the count as it changes.
 */
export function NewPostsBanner({ count, onShow }: NewPostsBannerProps) {
  return (
    <div role="status" className="sticky top-14 z-10 flex h-0 justify-center md:top-2">
      {count > 0 && (
        <button
          type="button"
          onClick={onShow}
          className="mt-2 inline-flex h-fit items-center gap-1.5 rounded-full bg-sky-600 px-4 py-1.5 text-sm font-semibold text-white shadow-md hover:bg-sky-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:bg-sky-500 dark:text-zinc-950 dark:hover:bg-sky-400"
        >
          <Icon icon={ArrowUp} size={ICON_SIZE} />
          {plural(count, 'new post')}
        </button>
      )}
    </div>
  );
}
