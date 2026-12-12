/** 방이 바뀌었다는 신호만 Supabase Realtime Broadcast로 보낸다. 내용은 싣지 않는다. */
export function createBroadcastNotifier(url: string, serviceKey: string): (roomId: string) => Promise<void> {
  const endpoint = `${url.replace(/\/+$/, '')}/realtime/v1/api/broadcast`;
  return async (roomId) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: [{ topic: `room:${roomId}`, event: 'changed', payload: {} }] }),
    });
    if (!res.ok) throw new Error(`broadcast 실패: ${res.status}`);
  };
}
