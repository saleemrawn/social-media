const POST_ROOM_PREFIX = 'post:';

/** The room for every socket of one user. */
export function userRoom(userId: string): string {
  return `user:${userId}`;
}

/** The room for the sockets subscribed to one post (spec section 8). */
export function postRoom(postId: string): string {
  return `${POST_ROOM_PREFIX}${postId}`;
}

/** The post ids among `rooms`, e.g. a socket's `rooms`. */
export function postIdsIn(rooms: Iterable<string>): string[] {
  return [...rooms]
    .filter((room) => room.startsWith(POST_ROOM_PREFIX))
    .map((room) => room.slice(POST_ROOM_PREFIX.length));
}
