-- Let every mariner save a career goal, not only licensed deck/engine officers.
--
-- Why: setup now asks everyone "What position do you want to work toward?",
-- including prospective mariners with no MMC and unlicensed mariners aiming
-- for AB, QMED or the steward department. Before this change:
--   * current_credential was required and only accepted officer licenses, so
--     someone without a license could not save a goal at all;
--   * target_credential only accepted officer licenses.
--
-- This only loosens rules: every existing row stays valid, nothing is deleted.

BEGIN;

-- A prospective or unlicensed mariner has no officer license yet (NULL).
-- The existing check still applies whenever a value is given.
ALTER TABLE public.career_goals
  ALTER COLUMN current_credential DROP NOT NULL;

-- Add entry-level and steward goals, plus an explicit "not sure yet".
ALTER TABLE public.career_goals
  DROP CONSTRAINT career_goals_target_credential_check;

ALTER TABLE public.career_goals
  ADD CONSTRAINT career_goals_target_credential_check CHECK (
    target_credential = ANY (ARRAY[
      'third_mate', 'second_mate', 'chief_mate', 'master',
      'third_ae', 'second_ae', 'first_ae', 'chief_engineer',
      'able_seaman', 'qmed', 'chief_steward', 'not_sure'
    ])
  );

COMMIT;
