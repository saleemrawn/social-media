import { LoaderCircle } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';
import { classNames } from '@/shared/utils/classNames';
import { Icon } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
/** `icon` is a small square for an icon-only button; give it an `aria-label`. */
export type ButtonSize = 'sm' | 'md' | 'icon';

const SPINNER_SIZE = 16;

const BASE_CLASSES =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    'bg-sky-600 text-white enabled:hover:bg-sky-700 dark:bg-sky-500 dark:text-zinc-950 dark:enabled:hover:bg-sky-400',
  secondary:
    'border border-zinc-300 bg-white text-zinc-900 enabled:hover:bg-zinc-100 ' +
    'dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:enabled:hover:bg-zinc-800',
  ghost:
    'text-zinc-700 enabled:hover:bg-zinc-100 dark:text-zinc-300 dark:enabled:hover:bg-zinc-800',
  danger:
    'bg-red-600 text-white enabled:hover:bg-red-700 dark:bg-red-500 dark:enabled:hover:bg-red-400',
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  icon: 'size-8',
};

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and disables the button while an action is in flight. */
  isLoading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled === true || isLoading}
      aria-busy={isLoading || undefined}
      className={classNames(BASE_CLASSES, VARIANT_CLASSES[variant], SIZE_CLASSES[size], className)}
      {...props}
    >
      {isLoading && <Icon icon={LoaderCircle} size={SPINNER_SIZE} className="animate-spin" />}
      {children}
    </button>
  );
}
