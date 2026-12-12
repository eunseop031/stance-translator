'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoomView } from '@/domain/view';
import { fetchView, ApiError } from './api';

const POLL_MS = 4000;

let browserClient: SupabaseClient | null = null;
function getBrowserClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  browserClient ??= createClient(url, key, { auth: { persistSession: false } });
  return browserClient;
}

export function useRoomView(roomId: string, token: string | null) {
  const [view, setViewState] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const seq = useRef(0);
  const terminal = useRef(false);
  const inFlight = useRef(false);
  const queued = useRef(false);

  const refresh = useCallback(() => {
    if (!token) return;
    function run() {
      if (terminal.current) return;
      // 진행 중인 요청이 있으면 겹쳐 시작하지 않고, 끝난 뒤 한 번 더 가져온다
      if (inFlight.current) {
        queued.current = true;
        return;
      }
      inFlight.current = true;
      // setView가 끼어들면 seq가 달라져 이 결과는 오래된 것이라 버린다
      const mine = seq.current;
      const done = () => {
        inFlight.current = false;
        if (queued.current && alive.current) {
          queued.current = false;
          run();
        }
      };
      fetchView(roomId, token!).then(
        (v) => {
          done();
          if (!alive.current || mine !== seq.current) return;
          setViewState(v);
          setError(null);
        },
        (e) => {
          done();
          if (!alive.current || mine !== seq.current) return;
          const code = e instanceof ApiError ? e.code : 'internal';
          if (code === 'not_found' || code === 'forbidden') terminal.current = true;
          setError(code);
        },
      );
    }
    run();
  }, [roomId, token]);

  const setView = useCallback((v: RoomView) => {
    seq.current++;
    setViewState(v);
    setError(null);
  }, []);

  useEffect(() => {
    alive.current = true;
    terminal.current = false;
    // 토큰이 바뀌면 이전 토큰의 오류를 지운다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null);
    if (!token) return;
    refresh();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    let cleanupRealtime: (() => void) | null = null;
    try {
      const client = getBrowserClient();
      if (client) {
        const channel = client
          .channel(`room:${roomId}`)
          .on('broadcast', { event: 'changed' }, () => refresh())
          .subscribe();
        cleanupRealtime = () => {
          void client.removeChannel(channel);
        };
      }
    } catch {
      // 실시간을 쓸 수 없으면 폴링만 쓴다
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
