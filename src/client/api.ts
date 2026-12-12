import type { Hierarchy, Relationship } from '@/domain/types';
import type { RoomView } from '@/domain/view';
import type { Action } from '@/domain/actions';

export class ApiError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'ApiError';
  }
}

const TOKEN_HEADER = 'x-participant-token';

async function call<T>(url: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  const headers: Record<string, string> = {};
  if (rest.body) headers['Content-Type'] = 'application/json';
  if (token) headers[TOKEN_HEADER] = token;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, headers, cache: 'no-store' });
  } catch {
    throw new ApiError('network');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(typeof data?.error === 'string' ? data.error : 'internal');
  return data as T;
}

export function createRoom(body: { relationship: Relationship; hierarchy: Hierarchy | null }) {
  return call<{ roomId: string; token: string }>('/api/rooms', { method: 'POST', body: JSON.stringify(body) });
}

export function joinRoom(roomId: string) {
  return call<{ token: string }>(`/api/rooms/${roomId}/join`, { method: 'POST' });
}

export function fetchView(roomId: string, token: string) {
  return call<RoomView>(`/api/rooms/${roomId}`, { token });
}

export function act(roomId: string, token: string, action: Action) {
  return call<RoomView>(`/api/rooms/${roomId}/actions`, { method: 'POST', body: JSON.stringify(action), token });
}

const tokenKey = (roomId: string) => `stance:token:${roomId}`;

export function getToken(roomId: string): string | null {
  try {
    return localStorage.getItem(tokenKey(roomId));
  } catch {
    return null;
  }
}

export function saveToken(roomId: string, token: string): void {
  try {
    localStorage.setItem(tokenKey(roomId), token);
  } catch {
    // 저장 실패 시 이번 방문에서만 쓸 수 있다
  }
}
