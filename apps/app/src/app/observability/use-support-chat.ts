import type { PostHog } from 'posthog-js';
import { useCallback, useEffect, useState } from 'react';

import { getSupportIdentity, type MeResponse } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useAuth } from '@/features/auth/auth-context';

import { hasConversation, loadSupport, openSupportChat, stopSupport } from './support';

// Runs whatever the analytics and replay choices say, and only for a member who asked for it, now
// or in a conversation still open (ADR 056).
export function useSupportChat(me: MeResponse | undefined) {
  const { session } = useAuth();
  const { request } = useApi();
  const userId = session?.user.id;
  const name = me?.profile?.fullName;
  const email = me?.user.email ?? undefined;
  const member = Boolean(me?.membership);
  const [client, setClient] = useState<PostHog | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!userId) return;
    return () => {
      stopSupport();
      setClient(null);
      setUnreadCount(0);
    };
  }, [userId]);

  const connect = useCallback(
    () =>
      loadSupport({
        name,
        email,
        async identity() {
          const identity = await getSupportIdentity({ ...request });
          if (identity.distinctId !== userId) throw new Error('The session changed.');
          return identity;
        },
      }),
    [request, userId, name, email]
  );

  useEffect(() => {
    if (client || !member || !hasConversation()) return;
    void connect()
      .then((support) => support && setClient(support))
      .catch(() => {});
  }, [client, member, connect]);

  useEffect(() => {
    if (!client) return;
    let active = true;
    async function refresh() {
      if (!client?.conversations.isAvailable()) return;
      try {
        const tickets = await client.conversations.getTickets({ limit: 100 });
        if (active)
          setUnreadCount(
            tickets?.results.reduce((sum, ticket) => sum + (ticket.unread_count ?? 0), 0) ?? 0
          );
      } catch {
        if (active) setUnreadCount(0);
      }
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30_000);
    const onVisibilityChange = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [client]);

  const openSupport = useCallback(async () => {
    if (!member) return false;
    try {
      const support = client ?? (await connect());
      if (!support) return false;
      setClient(support);
      const opened = await openSupportChat(support);
      if (opened) setUnreadCount(0);
      return opened;
    } catch {
      return false;
    }
  }, [client, connect, member]);

  return { openSupport, unreadCount };
}
