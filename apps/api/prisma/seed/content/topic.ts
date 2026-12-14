/**
 * A technology topic of the seed's hand-written posts. Each post is used once as a top-level
 * post; a reply is drawn from the topic of its thread, so it has to fit any post (or reply) in
 * the topic.
 */
export interface SeedTopic {
  name: string;
  posts: readonly string[];
  replies: readonly string[];
}
