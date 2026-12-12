'use client';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
const snapshot = () => new URLSearchParams(window.location.search).get('demo') === '1';

/** URL에 ?demo=1이 있으면 true. 서버 렌더에서는 false. */
export function useDemo(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
