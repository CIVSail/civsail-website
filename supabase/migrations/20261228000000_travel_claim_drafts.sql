-- ============================================================================
-- CIVSail: Travel claim drafts
-- Lets a signed-in user save one unfinished claim and resume it on any device
-- ============================================================================

-- The form's answers and current step. Never holds the DoD ID or uploaded files.
ALTER TABLE public.travel_claims ADD COLUMN IF NOT EXISTS form_data JSONB;

-- People who sign up from the travel claim tool have no profile until onboarding,
-- so claims belong to the account instead of the profile.
ALTER TABLE public.travel_claims DROP CONSTRAINT IF EXISTS travel_claims_user_id_fkey;
ALTER TABLE public.travel_claims ADD CONSTRAINT travel_claims_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- Stops two devices from each creating a draft
CREATE UNIQUE INDEX IF NOT EXISTS idx_travel_claims_one_draft_per_user
  ON public.travel_claims (user_id) WHERE status = 'draft';

CREATE OR REPLACE TRIGGER set_travel_claims_updated_at
  BEFORE UPDATE ON public.travel_claims
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP POLICY IF EXISTS "Users can delete own travel claim drafts" ON public.travel_claims;
CREATE POLICY "Users can delete own travel claim drafts"
  ON public.travel_claims FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND status = 'draft');
