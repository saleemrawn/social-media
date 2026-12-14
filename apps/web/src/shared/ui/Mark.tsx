import { classNames } from '@/shared/utils/classNames';

/** One raven: a crescent of a 40-unit circle, its inner edge cut by a 60-unit arc. */
const CRESCENT = 'M58.32 10.87A40 40 0 0 1 58.32 89.13A60 60 0 0 0 58.32 10.87Z';
const EYE_RADIUS = 9;

export interface MarkProps {
  /** Accessible name. Without one the mark is decorative. */
  label?: string;
  /** Plays the intro once: the ravens circle in, then the eye opens (not under reduced motion). */
  animate?: boolean;
  className?: string;
}

/**
 * The Odin mark: two ravens around the eye. The ravens draw in `currentColor`, so text colours
 * style them; the eye is always Mead.
 */
export function Mark({ label, animate = false, className }: MarkProps) {
  const a11yProps = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <svg
      viewBox="9 9 82 82"
      fill="currentColor"
      focusable="false"
      className={classNames('shrink-0', className)}
      {...a11yProps}
    >
      <g transform="rotate(-24 50 50)">
        <path d={CRESCENT} className={animate ? 'odin-wing-a' : undefined} />
        <g transform="rotate(180 50 50)">
          <path d={CRESCENT} className={animate ? 'odin-wing-b' : undefined} />
        </g>
        <circle
          cx="50"
          cy="50"
          r={EYE_RADIUS}
          className={classNames('fill-mead', animate && 'odin-eye')}
        />
      </g>
    </svg>
  );
}
