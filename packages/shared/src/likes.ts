/** POST and DELETE /posts/:id/like: the post's like state as the viewer sees it (spec section 7). */
export interface LikeResponse {
  likeCount: number;
  likedByMe: boolean;
}
