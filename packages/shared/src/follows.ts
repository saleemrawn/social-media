/** A public account is followed at once; a private one gets a follow request (spec 5.4). */
export const FOLLOW_STATES = Object.freeze(['following', 'requested'] as const);

export type FollowState = (typeof FOLLOW_STATES)[number];

/** POST /users/:username/follow */
export interface FollowResponse {
  state: FollowState;
}
