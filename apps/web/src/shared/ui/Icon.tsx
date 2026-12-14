import type { LucideIcon, LucideProps } from 'lucide-react';

/** Spec section 11: 20px icons at stroke width 1.8 (the brand's interface icons), not Lucide's default of 2. */
export const ICON_SIZE = 20;
export const ICON_STROKE_WIDTH = 1.8;

export interface IconProps extends Omit<LucideProps, 'ref' | 'aria-label' | 'aria-hidden'> {
  icon: LucideIcon;
  /** Accessible name for an icon that carries meaning. Without one the icon is decorative. */
  label?: string;
}

/** A Lucide icon with the app's defaults. It draws in `currentColor`, so text colours style it. */
export function Icon({
  icon: LucideComponent,
  label,
  size = ICON_SIZE,
  strokeWidth = ICON_STROKE_WIDTH,
  ...props
}: IconProps) {
  const a11yProps = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <LucideComponent
      size={size}
      strokeWidth={strokeWidth}
      focusable="false"
      {...a11yProps}
      {...props}
    />
  );
}
