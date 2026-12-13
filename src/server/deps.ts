import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { after } from 'next/server';
import { withDemoFallback } from '@/lib/ai/fallback';
import { createGeminiAi, geminiGenerateFn } from '@/lib/ai/gemini';
import { createBroadcastNotifier } from './notify';
import { createRoomService, type RoomService } from './room-service';
import { createSupabaseStore } from './store/supabase';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`환경 변수 ${name}가 설정되지 않았어요`);
  return value;
}

let service: RoomService | null = null;

/** 첫 사용 때 환경 변수를 읽어 만든다(가져오기만으로는 실패하지 않는다). */
export function getRoomService(): RoomService {
  if (service) return service;
  const ai = withDemoFallback(
    createGeminiAi({ generate: geminiGenerateFn(requireEnv('GEMINI_API_KEY')), model: requireEnv('GEMINI_MODEL') }),
  );
  const url = requireEnv('SUPABASE_URL');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const client = createClient(url, serviceKey, { auth: { persistSession: false } });
  service = createRoomService({
    store: createSupabaseStore(client),
    ai,
    notify: createBroadcastNotifier(url, serviceKey),
    defer: (task) => after(task),
    now: () => new Date(),
    newId: () => randomBytes(9).toString('base64url'),
    newToken: () => randomUUID(),
  });
  return service;
}
