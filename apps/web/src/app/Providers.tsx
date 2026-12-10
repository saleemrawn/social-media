import type { ReactNode } from 'react';
import { Toaster } from '@/shared/ui';

/** App-wide providers. B2 wraps the children in AuthProvider; B11 adds SocketProvider. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}
