import { Toaster as SonnerToaster } from 'sonner';

/**
 * The single toast outlet, top-center on every screen size. `theme="system"` follows
 * prefers-color-scheme like the rest of the app; below 600px sonner spans the full width.
 */
export function Toaster() {
  return <SonnerToaster position="top-center" theme="system" />;
}
