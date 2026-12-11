import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { resetClientState } from '@/shared/api/client';
import { setSession } from '@/shared/api/session';
import { installIntersectionObserver, resetIntersectionObservers } from './intersectionObserver';
import { server } from './server';

installIntersectionObserver();

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  setSession(null);
  resetClientState();
  resetIntersectionObservers();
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
