import { act } from '@testing-library/react';

let observers: ReadonlySet<FakeIntersectionObserver> = new Set();

/**
 * jsdom has no IntersectionObserver. This stand-in records what is observed, and tests decide
 * when an element scrolls into view with `intersectAll`.
 */
class FakeIntersectionObserver {
  readonly root = null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[] = [0];
  private targets: ReadonlySet<Element> = new Set();

  constructor(
    private readonly callback: IntersectionObserverCallback,
    options: IntersectionObserverInit = {},
  ) {
    this.rootMargin = options.rootMargin ?? '0px';
    observers = new Set([...observers, this]);
  }

  observe(target: Element): void {
    this.targets = new Set([...this.targets, target]);
  }

  unobserve(target: Element): void {
    this.targets = new Set([...this.targets].filter((element) => element !== target));
  }

  disconnect(): void {
    this.targets = new Set();
    observers = new Set([...observers].filter((observer) => observer !== this));
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  get observed(): readonly Element[] {
    return [...this.targets];
  }

  fire(isIntersecting: boolean): void {
    const entries = this.observed.map(
      (target) => ({ target, isIntersecting }) as IntersectionObserverEntry,
    );
    if (entries.length > 0) this.callback(entries, this as unknown as IntersectionObserver);
  }
}

export function installIntersectionObserver(): void {
  globalThis.IntersectionObserver =
    FakeIntersectionObserver as unknown as typeof IntersectionObserver;
}

/** Every element an observer is watching now. */
export function observedElements(): readonly Element[] {
  return [...observers].flatMap((observer) => observer.observed);
}

/** The `rootMargin` of each live observer. */
export function observerMargins(): readonly string[] {
  return [...observers].map((observer) => observer.rootMargin);
}

/** Reports every observed element as scrolled into (or out of) view. */
export function intersectAll(isIntersecting = true): void {
  act(() => {
    [...observers].forEach((observer) => observer.fire(isIntersecting));
  });
}

export function resetIntersectionObservers(): void {
  observers = new Set();
}
