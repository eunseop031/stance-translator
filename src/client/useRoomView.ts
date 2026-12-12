'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import type { RoomView } from '@/domain/view';
import { fetchView, ApiError } from './api';

const POLL_MS = 4000;

export function useRoomView(roomId: string, token: string | null) {
  const [view, setViewState] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const refresh = useCallback(() => {
    if (!token) return;
    fetchView(roomId, token).then(
      (v) => {
        if (!alive.current) return;
        setViewState(v);
        setError(null);
      },
      (e) => {
        if (alive.current) setError(e instanceof ApiError ? e.code : 'internal');
      },
    );
  }, [roomId, token]);

  const setView = useCallback((v: RoomView) => {
    setViewState(v);
    setError(null);
  }, []);

  useEffect(() => {
    alive.current = true;
    if (!token) return;
    refresh();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    let cleanupRealtime: (() => void) | null = null;
    if (url && key) {
      try {
        const client = createClient(url, key);
        const channel = client
          .channel(`room:${roomId}`)
          .on('broadcast', { event: 'changed' }, () => refresh())
          .subscribe();
        cleanupRealtime = () => {
          void client.removeChannel(channel);
        };
      } catch {
        // 실시간을 쓸 수 없으면 폴링만 쓴다
      }
    }

    return () => {
      alive.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      cleanupRealtime?.();
    };
  }, [roomId, token, refresh]);

  return { view, error, setView, refresh };
}
