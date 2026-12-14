import { describe, expect, test } from 'vitest';
import { ApiError, fieldErrors, isApiStatus, NetworkError } from './errors';

describe('ApiError.fromResponse', () => {
  test('reads the error envelope and Retry-After', async () => {
    const response = new Response(
      JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } }),
      { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '42' } },
    );

    const error = await ApiError.fromResponse(response);

    expect(error).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many requests',
      retryAfterSeconds: 42,
    });
  });

  test('keeps the details of a validation error', async () => {
    const details = [{ field: 'username', message: 'Username is required' }];
    const response = Response.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details } },
      { status: 400 },
    );

    const error = await ApiError.fromResponse(response);

    expect(error.details).toEqual(details);
    expect(error.retryAfterSeconds).toBeNull();
  });

  test.each([
    ['an HTML page', new Response('<h1>Bad gateway</h1>', { status: 502 })],
    ['JSON without the envelope', Response.json({ nope: true }, { status: 500 })],
    ['an unknown code', Response.json({ error: { code: 'WAT', message: 'x' } }, { status: 500 })],
  ])('turns %s into a generic INTERNAL_ERROR', async (_label, response) => {
    const error = await ApiError.fromResponse(response);

    expect(error).toMatchObject({ status: response.status, code: 'INTERNAL_ERROR' });
    expect(error.message).toBe("That didn't work. Try again.");
  });
});

describe('fieldErrors', () => {
  test('maps validation details to the first message per field', () => {
    const error = new ApiError(400, 'VALIDATION_ERROR', 'Invalid input', [
      { field: 'email', message: 'Enter a valid email address' },
      { field: 'email', message: 'Email is too long' },
      { field: 'password', message: 'Password is required' },
    ]);

    expect(fieldErrors(error)).toEqual({
      email: 'Enter a valid email address',
      password: 'Password is required',
    });
  });

  test('maps conflict details too', () => {
    const error = new ApiError(409, 'CONFLICT', 'Taken', [
      { field: 'username', message: 'That username is taken' },
    ]);

    expect(fieldErrors(error)).toEqual({ username: 'That username is taken' });
  });

  test.each([
    ['another code', new ApiError(401, 'UNAUTHORIZED', 'No', [{ field: 'x', message: 'y' }])],
    ['malformed details', new ApiError(400, 'VALIDATION_ERROR', 'Bad', [{ field: 1 }, 'oops'])],
    ['no details', new ApiError(400, 'VALIDATION_ERROR', 'Bad')],
    ['a network error', new NetworkError(new TypeError('Failed to fetch'))],
    ['a plain error', new Error('boom')],
  ])('returns no field errors for %s', (_label, error) => {
    expect(fieldErrors(error)).toEqual({});
  });
});

describe('isApiStatus', () => {
  const notFound = new ApiError(404, 'NOT_FOUND', 'Not found');

  test('is true for an ApiError with one of the statuses', () => {
    expect(isApiStatus(notFound, 400, 404)).toBe(true);
  });

  test('is false for an ApiError with another status', () => {
    expect(isApiStatus(notFound, 403)).toBe(false);
  });

  test('is false for anything that is not an ApiError', () => {
    expect(isApiStatus(new NetworkError(new Error('offline')), 404)).toBe(false);
    expect(isApiStatus(null, 404)).toBe(false);
  });
});
