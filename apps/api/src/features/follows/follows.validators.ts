import { param } from 'express-validator';

/** `:userId` in /me/follow-requests: the requester's id. */
export function userIdParam() {
  return param('userId').isUUID().withMessage('Invalid user id');
}
