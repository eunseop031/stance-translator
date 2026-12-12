import { createClient } from '@supabase/supabase-js';
import { describe } from 'vitest';
import { createSupabaseStore } from '@/server/store/supabase';
import { runStoreContract } from './contract';

describe.skipIf(!process.env.SUPABASE_TEST_URL)('supabase store', () => {
  const client = createClient(process.env.SUPABASE_TEST_URL ?? 'http://localhost', process.env.SUPABASE_TEST_KEY ?? 'unset', {
    auth: { persistSession: false },
  });
  const created: string[] = [];
  runStoreContract('supabase', () => ({
    store: createSupabaseStore(client),
    newId: () => {
      const id = `test-${crypto.randomUUID()}`;
      created.push(id);
      return id;
    },
    cleanup: async () => {
      await client.from('rooms').delete().in('id', created.splice(0));
    },
  }));
});
