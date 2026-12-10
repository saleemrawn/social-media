import { User } from 'lucide-react';
import { useState } from 'react';
import { classNames } from '@/shared/utils/classNames';
import { getInitials } from '@/shared/utils/initials';
import { Icon } from './Icon';

export type AvatarSize = 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Readonly<Record<AvatarSize, string>> = {
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-20 text-2xl',
};

export interface AvatarProps {
  /** The user's `avatarUrl`; null when they have none. */
  src: string | null;
  /** The name the avatar stands for: its alt text and the source of the initials fallback. */
  name: string;
  size?: AvatarSize;
  className?: string;
}

/** A round avatar that falls back to initials when there is no image or it fails to load. */
export function Avatar({ src, name, size = 'md', className }: AvatarProps) {
  // Remembering which URL failed (rather than a flag) means a new `src` is tried again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const classes = classNames(
    'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full',
    'bg-zinc-200 font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
    SIZE_CLASSES[size],
    className,
  );

  if (src !== null && src !== failedSrc) {
    return (
      <img
        src={src}
        alt={name}
        className={classNames(classes, 'object-cover')}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  const initials = getInitials(name);
  return (
    <span role="img" aria-label={name} className={classes}>
      {initials || <Icon icon={User} />}
    </span>
  );
}
