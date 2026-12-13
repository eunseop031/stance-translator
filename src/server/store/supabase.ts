import type { SupabaseClient } from '@supabase/supabase-js';
import { upgradeRoom } from '@/domain/legacy';
import { ROOM_TTL_MS } from '@/domain/transitions';
import type { RoomStore } from './types';

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export function createSupabaseStore(client: SupabaseClient): RoomStore {
  const table = () => client.from('rooms');
  return {
    async insert(room) {
      const { error } = await table().insert({
        id: room.id,
        data: room,
        created_at: room.createdAt,
      });
      check(error);
    },
    async get(id) {
      const { data, error } = await table()
        .select('data, version')
        .eq('id', id)
        .maybeSingle();
      check(error);
      return data ? { room: upgradeRoom(data.data), version: data.version as number } : null;
    },
    async update(id, expectedVersion, room) {
      const { data, error } = await table()
        .update({ data: room, version: expectedVersion + 1 })
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('id');
      check(error);
      return (data?.length ?? 0) === 1;
    },
    async remove(id) {
      const { error } = await table().delete().eq('id', id);
      check(error);
    },
    async removeExpired(now) {
      const cutoff = new Date(now.getTime() - ROOM_TTL_MS).toISOString();
      const { data, error } = await table().delete().lte('created_at', cutoff).select('id');
      check(error);
      return data?.length ?? 0;
    },
  };
}
