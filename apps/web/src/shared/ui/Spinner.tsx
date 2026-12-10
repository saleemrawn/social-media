import { LoaderCircle } from 'lucide-react';
import { classNames } from '@/shared/utils/classNames';
import { Icon } from './Icon';

export interface SpinnerProps {
  /** Announced to screen readers. */
  label?: string;
  size?: number;
  className?: string;
}

export function Spinner({ label = 'Loading', size, className }: SpinnerProps) {
  return (
    <span role="status" className={classNames('inline-flex items-center', className)}>
      <Icon icon={LoaderCircle} size={size} className="animate-spin" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
