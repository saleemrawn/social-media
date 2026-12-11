import { render } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { intersectAll, observedElements, observerMargins } from '@/test/intersectionObserver';
import { INFINITE_SCROLL_MARGIN, useInfiniteScroll } from './useInfiniteScroll';

function Sentinel({ onReachEnd, isEnabled }: { onReachEnd: () => void; isEnabled: boolean }) {
  const sentinelRef = useInfiniteScroll(onReachEnd, { isEnabled });
  return <div data-testid="sentinel" ref={sentinelRef} />;
}

describe('useInfiniteScroll', () => {
  test('calls back when the sentinel scrolls near the viewport', () => {
    const onReachEnd = vi.fn();
    render(<Sentinel onReachEnd={onReachEnd} isEnabled />);

    intersectAll();

    expect(onReachEnd).toHaveBeenCalledTimes(1);
    expect(observerMargins()).toEqual([INFINITE_SCROLL_MARGIN]);
  });

  test('ignores the sentinel leaving the viewport', () => {
    const onReachEnd = vi.fn();
    render(<Sentinel onReachEnd={onReachEnd} isEnabled />);

    intersectAll(false);

    expect(onReachEnd).not.toHaveBeenCalled();
  });

  test('observes nothing while disabled', () => {
    const onReachEnd = vi.fn();
    render(<Sentinel onReachEnd={onReachEnd} isEnabled={false} />);

    intersectAll();

    expect(observedElements()).toHaveLength(0);
    expect(onReachEnd).not.toHaveBeenCalled();
  });

  test('observes again once re-enabled, so a sentinel still in view loads the next page', () => {
    const onReachEnd = vi.fn();
    const { rerender, getByTestId } = render(<Sentinel onReachEnd={onReachEnd} isEnabled />);

    rerender(<Sentinel onReachEnd={onReachEnd} isEnabled={false} />);
    expect(observedElements()).toHaveLength(0);
    rerender(<Sentinel onReachEnd={onReachEnd} isEnabled />);

    expect(observedElements()).toEqual([getByTestId('sentinel')]);
  });

  test('calls the latest callback without observing again', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Sentinel onReachEnd={first} isEnabled />);

    rerender(<Sentinel onReachEnd={second} isEnabled />);
    intersectAll();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(observedElements()).toHaveLength(1);
  });

  test('stops observing on unmount', () => {
    const { unmount } = render(<Sentinel onReachEnd={vi.fn()} isEnabled />);

    unmount();

    expect(observedElements()).toHaveLength(0);
  });
});
