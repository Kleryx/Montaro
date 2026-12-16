'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { API_URL } from '@/lib/api';

import { inboxKey, menuKey, unreadKey } from './api';

/** Without a working stream, the count and the list reload this often. */
export const POLL_MS = 30_000;
const GIVE_UP_AFTER = 3;

const payload = z.object({ unread: z.number().int().nonnegative() });

/**
 * Real time through Server-Sent Events (`GET /me/notifications/stream`). An event carries only the
 * unread count and the ids; the content is read again through the normal endpoints. The server
 * closes each connection after about a minute and EventSource reconnects by itself, sending
 * `Last-Event-ID`, so nothing is lost in between.
 *
 * When the stream cannot be kept (no `EventSource`, a proxy that cuts it, the API unreachable),
 * `live` becomes false and the caller polls `unread-count` instead.
 */
export function useNotificationsStream(enabled: boolean): { live: boolean } {
  const client = useQueryClient();
  const [live, setLive] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    if (typeof EventSource === 'undefined') {
      setLive(false);
      return;
    }
    const source = new EventSource(`${API_URL}/api/v1/me/notifications/stream`, {
      withCredentials: true,
    });
    let failures = 0;
    const readCount = (event: Event) => {
      try {
        const parsed = payload.safeParse(JSON.parse((event as MessageEvent<string>).data));
        if (parsed.success) client.setQueryData(unreadKey, { unread: parsed.data.unread });
      } catch {
        // A frame we cannot read: the next one, or the poll, corrects the count.
        void client.invalidateQueries({ queryKey: unreadKey });
      }
    };
    source.addEventListener('open', () => {
      failures = 0;
      setLive(true);
    });
    source.addEventListener('unread', (event) => {
      readCount(event);
      void client.invalidateQueries({ queryKey: menuKey });
    });
    source.addEventListener('notification', (event) => {
      readCount(event);
      void client.invalidateQueries({ queryKey: menuKey });
      void client.invalidateQueries({ queryKey: inboxKey });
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
