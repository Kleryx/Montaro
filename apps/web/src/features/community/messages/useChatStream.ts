'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { API_URL } from '@/lib/api';

/** Without a working stream, the chats reload this often. */
export const POLL_MS = 15_000;
const GIVE_UP_AFTER = 3;

/**
 * Real time through Server-Sent Events (`GET /community/messages/stream`). An event only says that
 * a chat has something new; the content is read again through the normal endpoints. The server
 * closes each connection after about a minute and EventSource reconnects by itself; every
 * (re)connection also reloads the chats, so nothing is missed in between.
 *
 * When the stream cannot be opened (no `EventSource`, a proxy that cuts it, the API unreachable),
 * `live` becomes false and the screens reload every `POLL_MS` instead.
 */
export function useChatStream(): { live: boolean } {
  const client = useQueryClient();
  const [live, setLive] = useState(true);

  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      setLive(false);
      return;
    }
    const source = new EventSource(`${API_URL}/api/v1/community/messages/stream`, {
      withCredentials: true,
    });
    let failures = 0;
    const refresh = () => {
      void client.invalidateQueries({ queryKey: ['community', 'conversations'] });
      void client.invalidateQueries({ queryKey: ['community', 'messages'] });
      void client.invalidateQueries({ queryKey: ['community', 'conversation'] });
    };
    source.addEventListener('open', () => {
      failures = 0;
      setLive(true);
      refresh();
    });
    source.addEventListener('message', refresh);
    source.addEventListener('error', () => {
      failures += 1;
      if (failures >= GIVE_UP_AFTER || source.readyState === EventSource.CLOSED) {
        setLive(false);
        if (source.readyState === EventSource.CLOSED) source.close();
      }
    });
    return () => source.close();
  }, [client]);

  return { live };
}

