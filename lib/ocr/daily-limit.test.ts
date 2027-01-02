import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { DAILY_LIMIT, isOverDailyLimit } from './daily-limit';

const USER_ID = '00000000-0000-0000-0000-000000000001';

/** A database that already has this many of today's records, and remembers what it was asked */
function fakeDatabase(records: number, addStatus = 201) {
  const requests: string[] = [];
  const supabase = createClient('http://database.test', 'made-up-key', {
    global: {
      fetch: async (url, init) => {
        requests.push(`${init?.method} ${decodeURIComponent(String(url))}`);
        if (init?.method === 'POST') {
          if (addStatus === 201) records++;
          return new Response(addStatus === 201 ? null : '{"message":"no"}', { status: addStatus });
        }
        return new Response(null, { headers: { 'content-range': `*/${records}` } });
      },
    },
  });
  return { supabase, requests };
}

test('the last document of the day is read, and the next one is not', async () => {
  const { supabase, requests } = fakeDatabase(DAILY_LIMIT - 1);
  assert.equal(await isOverDailyLimit(supabase, USER_ID), false);
  assert.equal(await isOverDailyLimit(supabase, USER_ID), true);
  // Only this person's documents from today count
  assert.match(requests[1], new RegExp(`user_id=eq.${USER_ID}`));
  assert.match(requests[1], /created_at=gte\.\d{4}-\d\d-\d\d(&|$)/);
});

test('uploads at the same moment cannot go over the limit together', async () => {
  const { supabase } = fakeDatabase(DAILY_LIMIT - 1);
  const results = await Promise.all([1, 2, 3].map(() => isOverDailyLimit(supabase, USER_ID)));
  assert.ok(results.filter((isOver) => !isOver).length <= 1);
});

test('nothing is read when the document cannot be counted', async () => {
  const { supabase } = fakeDatabase(0, 403);
  await assert.rejects(isOverDailyLimit(supabase, USER_ID), { name: 'DAILY_LIMIT_UNAVAILABLE' });
});
