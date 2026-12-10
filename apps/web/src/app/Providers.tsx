import type { ReactNode } from 'react';
import { AuthProvider } from '@/features/auth';
import { Toaster } from '@/shared/ui';

/** App-wide providers. B11 adds SocketProvider inside AuthProvider. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      {children}
      <Toaster />
    </AuthProvider>
  );
}
