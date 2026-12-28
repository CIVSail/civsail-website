-- ============================================================================
-- CIVSail: Final travel claims
-- Makes a finished claim and its PDF read-only, even through direct database access.
-- Run after 20261228000000_travel_claim_drafts.sql.
-- ============================================================================

-- "final" and not "submitted", because CIVSail doesn't send the claim to MSC
ALTER TABLE public.travel_claims DROP CONSTRAINT IF EXISTS travel_claims_status_check;
ALTER TABLE public.travel_claims ADD CONSTRAINT travel_claims_status_check
  CHECK (status IN ('draft', 'submitted', 'archived', 'final'));

-- Only drafts can change, so a final claim can't be edited or turned back into a draft
DROP POLICY IF EXISTS "Users can update own travel claims" ON public.travel_claims;
CREATE POLICY "Users can update own travel claims"
  ON public.travel_claims FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND status = 'draft')
  WITH CHECK (auth.uid() = user_id);

-- It's the mariner's own record, so they can still remove it
DROP POLICY IF EXISTS "Users can delete own final travel claims" ON public.travel_claims;
CREATE POLICY "Users can delete own final travel claims"
  ON public.travel_claims FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND status = 'final');

-- RESTRICTIVE policies only take access away, so these work with any existing storage rules.
-- The PDF unlocks when its claim is deleted.
DROP POLICY IF EXISTS "Final travel claim PDFs can't be replaced" ON storage.objects;
CREATE POLICY "Final travel claim PDFs can't be replaced"
  ON storage.objects AS RESTRICTIVE FOR UPDATE
  USING (bucket_id <> 'documents' OR NOT EXISTS (
    SELECT 1 FROM public.travel_claims
    WHERE status = 'final' AND package_path = objects.name
  ));

DROP POLICY IF EXISTS "Final travel claim PDFs can't be deleted" ON storage.objects;
CREATE POLICY "Final travel claim PDFs can't be deleted"
  ON storage.objects AS RESTRICTIVE FOR DELETE
  USING (bucket_id <> 'documents' OR NOT EXISTS (
    SELECT 1 FROM public.travel_claims
    WHERE status = 'final' AND package_path = objects.name
  ));
