import { Toaster as SonnerToaster } from 'sonner';
import { useTheme } from '@/shared/theme';

/**
 * The single toast outlet, top-center on every screen size, in the theme on screen (the
 * choice, or the OS scheme for System). Below 600px sonner spans the full width.
 */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return <SonnerToaster position="top-center" theme={resolvedTheme} />;
}
