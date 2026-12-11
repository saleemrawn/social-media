import { useEffect, useState } from 'react';

/** Fetches the resource. Must be stable (module-level, or `useCallback`). */
export type ResourceFetcher<T> = (signal: AbortSignal) => Promise<T>;

export type ResourceStatus = 'loading' | 'ready' | 'error';

interface ResourceState<T> {
  status: ResourceStatus;
  data: T | null;
  error: unknown;
}

const INITIAL_STATE: ResourceState<never> = { status: 'loading', data: null, error: null };

/**
 * One resource fetched on mount (spec section 11), e.g. a thread. The request is aborted on
 * unmount, so StrictMode's double mount and leaving the page are both safe. There is no reset:
 * to load another resource, key the component by its id so it mounts afresh.
 */
export function useResource<T>(fetch: ResourceFetcher<T>) {
  const [state, setState] = useState<ResourceState<T>>(INITIAL_STATE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // A response can still arrive after its request was aborted, so check the signal first.
    fetch(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data, error: null });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', data: null, error });
      },
    );
    return () => controller.abort();
  }, [fetch, attempt]);

  function retry(): void {
    setState(INITIAL_STATE);
    setAttempt((current) => current + 1);
  }

  return { ...state, retry };
}
