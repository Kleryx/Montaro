'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { API_URL } from '@/lib/api';

import { conversationsKey, unreadKey, unreadSchema } from './api';

/** Without a working stream, the counter and the recent chats reload this often. */
export const UNREAD_POLL_MS = 30_000;
const GIVE_UP_AFTER = 3;

/**
 * Real time for the chat icon of the top bar: the `unread` event of `/community/messages/stream`
 * carries the same body as `/messages/unread-count`; a `message` event says a chat has something
 * new, so the recent chats are read again. EventSource reconnects by itself (the server closes
 * each connection after about a minute). When the stream cannot be kept, `live` is false and the
 * caller polls instead.
 */
export function useUnreadStream(enabled: boolean): { live: boolean } {
  const client = useQueryClient();
  const [live, setLive] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    if (typeof EventSource === 'undefined') {
      setLive(false);
      return;
    }
    const source = new EventSource(`${API_URL}/api/v1/community/messages/stream`, {
      withCredentials: true,
    });
    let failures = 0;
    source.addEventListener('open', () => {
      failures = 0;
      setLive(true);
      void client.invalidateQueries({ queryKey: conversationsKey });
    });
    source.addEventListener('unread', (event) => {
      try {
        const parsed = unreadSchema.safeParse(JSON.parse((event as MessageEvent<string>).data));
        if (parsed.success) {
          client.setQueryData(unreadKey, parsed.data);
          return;
        }
      } catch {
        // A frame we cannot read: read the counter again below.
      }
      void client.invalidateQueries({ queryKey: unreadKey });
    });
    source.addEventListener('message', () => {
      void client.invalidateQueries({ queryKey: conversationsKey });
      void client.invalidateQueries({ queryKey: unreadKey });
    });
    source.addEventListener('error', () => {
      failures += 1;
      if (failures >= GIVE_UP_AFTER || source.readyState === EventSource.CLOSED) {
        setLive(false);
        if (source.readyState === EventSource.CLOSED) source.close();
      }
    });
    return () => source.close();
  }, [client, enabled]);

  return { live };
}
