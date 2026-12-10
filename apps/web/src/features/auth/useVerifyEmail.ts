import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/shared/api';
import { notify } from '@/shared/ui';
import { verifyEmail } from './api';

const INVALID_LINK_MESSAGE = 'This verification link is invalid or has expired.';

/**
 * - `verifying`: in flight, or verified and being handed to `onVerified`;
 * - `rejected`: the link can't work (invalid, used, expired, superseded or its address taken);
 * - `failed`: anything else (network, rate limit), so the same token may be retried.
 */
export type VerifyOutcome =
  { kind: 'verifying' } | { kind: 'rejected'; message: string } | { kind: 'failed' };

const VERIFYING: VerifyOutcome = { kind: 'verifying' };

function outcomeFor(error: unknown): VerifyOutcome {
  if (error instanceof ApiError && error.code === 'INVALID_VERIFICATION_TOKEN') {
    return { kind: 'rejected', message: INVALID_LINK_MESSAGE };
  }
  if (error instanceof ApiError && error.code === 'CONFLICT') {
    return { kind: 'rejected', message: error.message };
  }
  notify.fromApiError(error);
  return { kind: 'failed' };
}

/**
 * Spends the single-use verification `token` once `isReady` (spec 5.10), then calls
 * `onVerified`. Each attempt runs at most once, so StrictMode's second effect run can't send
 * the token again; `retry` starts a new attempt after a `failed` one.
 */
export function useVerifyEmail(
  token: string | null,
  isReady: boolean,
  onVerified: () => Promise<void>,
) {
  const [outcome, setOutcome] = useState<VerifyOutcome>(() =>
    token === null ? { kind: 'rejected', message: INVALID_LINK_MESSAGE } : VERIFYING,
  );
  const [attempt, setAttempt] = useState(0);
  const startedAttemptRef = useRef<number | null>(null);

  useEffect(() => {
    if (token === null || !isReady || startedAttemptRef.current === attempt) return;
    startedAttemptRef.current = attempt;
    verifyEmail({ token }).then(onVerified, (error: unknown) => {
      setOutcome(outcomeFor(error));
    });
  }, [token, isReady, attempt, onVerified]);

  function retry(): void {
    setOutcome(VERIFYING);
    setAttempt((current) => current + 1);
  }

  return { outcome, retry };
}
