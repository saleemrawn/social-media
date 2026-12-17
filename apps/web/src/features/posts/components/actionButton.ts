import { FOCUS_RING } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';

export const ACTION_ICON_SIZE = 16;

/** An icon button at the end of a card's counts: as high as they are, with a larger hit area. */
export const ACTION_BUTTON_CLASSES = classNames(
  '-m-1 rounded-full p-1 transition-colors hover:text-accent',
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
  FOCUS_RING,
);
