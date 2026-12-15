import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { toast } from 'sonner';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { resetClientState } from '@/shared/api/client';
import { setSession } from '@/shared/api/session';
import { resetSockets } from './fakeSocket';
import { installMatchMedia, resetMatchMedia } from './matchMedia';
import { sendFormDataAsMultipartText } from './multipart';
import { server } from './server';

// No test opens a real socket: every test file gets fake ones it drives with `fakeSocket.ts`.
vi.mock('@/shared/realtime/socket', async () => {
  const { createFakeSocket } = await import('./fakeSocket');
  return { connectSocket: createFakeSocket };
});

installMatchMedia();

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  // Over MSW's patched fetch, so the encoded body is what MSW sees.
  sendFormDataAsMultipartText();
});

afterEach(() => {
  cleanup();
  // sonner keeps toasts in module state and replays the undismissed ones to the next Toaster
  // that mounts, so a toast from this test would show up in the next one.
  toast.dismiss();
  server.resetHandlers();
  setSession(null);
  resetClientState();
  resetSockets();
  resetMatchMedia();
  // The theme lives on <html> and in localStorage, outside what `cleanup` unmounts.
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.style.removeProperty('color-scheme');
});

afterAll(() => {
  server.close();
});

// jsdom has HTMLDialogElement but not its modal methods; mimic the `open` state they toggle.
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    },
  });
}

// jsdom doesn't lay anything out, so it has no scrollIntoView; the thread view calls it.
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom has no object URLs; the composer previews chosen images with them.
if (typeof URL.createObjectURL !== 'function') {
  let next = 0;
  URL.createObjectURL = () => {
    next += 1;
    return `blob:odin-test/${next}`;
  };
  URL.revokeObjectURL = () => {};
}
