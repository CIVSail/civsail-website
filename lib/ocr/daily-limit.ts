/**
 * Limits how many documents one person can have read in a day, because each one costs money.
 * Server only.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

/** A long trip has about 20 documents. 100 usually cost about 2 cents, or 60 cents if all are 20-page scans. */
export const DAILY_LIMIT = 100;

/**
 * Counts one more document for this person. People can't change or delete these records.
 *
 * shortcut: counts per account, add a limit per IP address if people make extra accounts
 * @returns true when they are over the limit, so the document shouldn't be read
 * @throws Error when it can't be counted, so a database problem never means unlimited reading
 */
export async function isOverDailyLimit(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const record = { user_id: userId, endpoint: 'travel-documents' };
  // Added before counting, so many uploads at the same moment can't all get through
  const added = await supabase.from('ai_rate_limits').insert(record);
  const today = new Date().toISOString().slice(0, 10);
  const { count } = await supabase
    .from('ai_rate_limits')
    .select('*', { count: 'exact', head: true })
    .match(record)
    .gte('created_at', today);

  if (added.error || count === null) {
    throw Object.assign(new Error('Upload not counted'), { name: 'DAILY_LIMIT_UNAVAILABLE' });
  }
  return count > DAILY_LIMIT;
}
