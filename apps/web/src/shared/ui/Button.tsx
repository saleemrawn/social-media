import { LoaderCircle } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';
import { classNames } from '@/shared/utils/classNames';
import { Icon } from './Icon';
import { FOCUS_RING } from './styles';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
/** `icon` is a small square for an icon-only button; give it an `aria-label`. */
export type ButtonSize = 'sm' | 'md' | 'icon';

const SPINNER_SIZE = 16;

const BASE_CLASSES = classNames(
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors',
  'disabled:cursor-not-allowed disabled:opacity-50',
  FOCUS_RING,
);

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary: 'bg-primary text-on-primary enabled:hover:bg-primary-hover',
  secondary: 'border border-line-strong bg-surface text-ink enabled:hover:bg-canvas',
  ghost: 'text-ink enabled:hover:bg-ink/5',
  danger: 'bg-danger-fill text-white enabled:hover:bg-danger-fill-hover',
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
