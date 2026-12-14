import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { resetClientState } from '@/shared/api/client';
import { setSession } from '@/shared/api/session';
import { resetSockets } from './fakeSocket';
import { installIntersectionObserver, resetIntersectionObservers } from './intersectionObserver';
import { installMatchMedia, resetMatchMedia } from './matchMedia';
import { sendFormDataAsMultipartText } from './multipart';
import { server } from './server';

// No test opens a real socket: every test file gets fake ones it drives with `fakeSocket.ts`.
vi.mock('@/shared/realtime/socket', async () => {
  const { createFakeSocket } = await import('./fakeSocket');
  return { connectSocket: createFakeSocket };
});

installIntersectionObserver();
installMatchMedia();

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  // Over MSW's patched fetch, so the encoded body is what MSW sees.
  sendFormDataAsMultipartText();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  setSession(null);
  resetClientState();
  resetSockets();
  resetIntersectionObservers();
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
