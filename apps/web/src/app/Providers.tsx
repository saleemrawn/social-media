import type { ReactNode } from 'react';
import { AuthProvider } from '@/features/auth';
import { SocketProvider } from '@/shared/realtime';
import { ThemeProvider } from '@/shared/theme';
import { Toaster } from '@/shared/ui';

/** App-wide providers: the theme, the session, its realtime connection and the toasts. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SocketProvider>{children}</SocketProvider>
        <Toaster />
      </AuthProvider>
    </ThemeProvider>
  );
}
