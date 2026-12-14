/**
 * The seed's hand-written post content, grouped by technology topic (spec section 4).
 */
import { validatePostContent } from '@odin/shared';
import { ai } from './ai.js';
import { gadgets } from './gadgets.js';
import { gaming } from './gaming.js';
import { hardware } from './hardware.js';
import { internet } from './internet.js';
import { linux } from './linux.js';
import { phones } from './phones.js';
import { programming } from './programming.js';
import { security } from './security.js';
import { smartHome } from './smartHome.js';
import type { SeedTopic } from './topic.js';
import { web } from './web.js';
import { work } from './work.js';

export type { SeedTopic } from './topic.js';

export const TOPICS: readonly SeedTopic[] = [
  ai,
  programming,
  web,
  phones,
  gaming,
  security,
  linux,
  hardware,
  smartHome,
  internet,
  work,
  gadgets,
];

/** Fails fast on an entry the API would refuse, or one that appears twice. */
export function assertValidContent(topics: readonly SeedTopic[]): void {
  const seen = new Set<string>();
  for (const topic of topics) {
    for (const text of [...topic.posts, ...topic.replies]) {
      const error = validatePostContent(text);
      if (error) throw new Error(`Seed content in "${topic.name}" is invalid (${error}): ${text}`);
      if (seen.has(text)) throw new Error(`Seed content in "${topic.name}" repeats: ${text}`);
      seen.add(text);
    }
  }
}
