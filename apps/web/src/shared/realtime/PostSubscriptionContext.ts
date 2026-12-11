import { createContext } from 'react';
import type { PostSubscriptions } from './postSubscriptions';

/**
 * The post subscriptions of the realtime connection, provided by `SocketProvider`. Null
 * outside it, where `usePostSubscription` does nothing.
 */
export const PostSubscriptionContext = createContext<PostSubscriptions | null>(null);
