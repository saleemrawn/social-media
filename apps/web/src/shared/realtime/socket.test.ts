import { io } from 'socket.io-client';
import { describe, expect, test, vi } from 'vitest';
import type * as SocketModule from './socket';

vi.mock('socket.io-client', () => ({ io: vi.fn(() => ({ id: 'socket' })) }));

// `setup.ts` mocks this module for every other test; this one checks the real thing.
const { connectSocket } = await vi.importActual<typeof SocketModule>('@/shared/realtime/socket');

describe('connectSocket', () => {
  test('connects to the same origin over WebSocket with the token in the handshake', () => {
    const socket = connectSocket('access-token-1');

    expect(socket).toEqual({ id: 'socket' });
    expect(io).toHaveBeenCalledWith({
      auth: { token: 'access-token-1' },
      transports: ['websocket'],
      forceNew: true,
    });
  });
});
