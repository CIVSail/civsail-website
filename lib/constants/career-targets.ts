/**
 * @file career-targets.ts
 * @description The positions a mariner can set as their career goal
 *              (career_goals.target_credential), with display labels.
 *
 * @purpose The onboarding & dashboard brief asks setup to collect a direction
 *          ("desired position, credential or sector, including 'Not sure
 *          yet'") from everyone, even users without an MMC. A credential alone
 *          doesn't establish what someone wants, so this is always self-declared.
 *
 * @note Values must match the career_goals_target_credential_check constraint
 *       (see supabase/migrations/20270101000000_career_goals_for_all_mariners.sql).
 *
 * @note The roadmap engine (lib/career-navigator/career-path-evaluator.ts)
 *       currently covers the deck officer ladder only. Other goals are saved
 *       and shown, with a "roadmap coming" message instead of a made-up path.
 */

import type { CredentialLevel } from '@/types/career-navigator';
import type { CareerTrack } from '@/lib/constants/career-tracks';

/** Every goal a mariner can pick. Officer licenses plus entry-level positions. */
export type CareerTarget =
  CredentialLevel | 'able_seaman' | 'qmed' | 'chief_steward' | 'not_sure';

export interface CareerTargetOption {
  value: CareerTarget;
  label: string;
}

export interface CareerTargetGroup {
  department: 'deck' | 'engine' | 'steward';
  label: string;
  options: CareerTargetOption[];
}

/** Goals grouped by department, in career order (entry level first). */
export const CAREER_TARGET_GROUPS: CareerTargetGroup[] = [
  {
    department: 'deck',
    label: 'Deck',
    options: [
      { value: 'able_seaman', label: 'Able Seaman (AB)' },
      { value: 'third_mate', label: 'Third Mate' },
      { value: 'second_mate', label: 'Second Mate' },
      { value: 'chief_mate', label: 'Chief Mate' },
      { value: 'master', label: 'Master' },
    ],
  },
  {
    department: 'engine',
    label: 'Engine',
    options: [
      {
        value: 'qmed',
        label: 'QMED (Qualified Member of the Engine Department)',
      },
      { value: 'third_ae', label: 'Third Assistant Engineer' },
      { value: 'second_ae', label: 'Second Assistant Engineer' },
      { value: 'first_ae', label: 'First Assistant Engineer' },
      { value: 'chief_engineer', label: 'Chief Engineer' },
    ],
  },
  {
    department: 'steward',
    label: 'Steward',
    options: [{ value: 'chief_steward', label: 'Chief Steward / Chief Cook' }],
  },
];

export const NOT_SURE_TARGET: CareerTargetOption = {
  value: 'not_sure',
  label: 'Not sure yet',
};

/** Officer licenses someone can already hold (career_goals.current_credential). */
export const CURRENT_LICENSE_OPTIONS: {
  value: CredentialLevel;
  label: string;
}[] = CAREER_TARGET_GROUPS.flatMap((g) => g.options).filter(
  (o): o is { value: CredentialLevel; label: string } =>
    o.value !== 'able_seaman' &&
    o.value !== 'qmed' &&
    o.value !== 'chief_steward'
);

const ALL_OPTIONS = [
  ...CAREER_TARGET_GROUPS.flatMap((g) => g.options),
  NOT_SURE_TARGET,
];

/** Display label for a stored goal value, e.g. 'able_seaman' → 'Able Seaman (AB)'. */
export function careerTargetLabel(value: string | null | undefined): string {
  return ALL_OPTIONS.find((o) => o.value === value)?.label ?? 'Not set';
}

export function isCareerTarget(value: unknown): value is CareerTarget {
  return ALL_OPTIONS.some((o) => o.value === value);
}

/**
 * Which departments' goals to offer, based on the career track picked in setup.
 * Cadets, "not sure" and "other" see everything: they may not have chosen a side.
 */
export function targetGroupsForTrack(
  track: CareerTrack | '' | null
): CareerTargetGroup[] {
  const department =
    track === 'licensed_deck' || track === 'unlicensed_deck'
      ? 'deck'
      : track === 'licensed_engine' || track === 'unlicensed_engine'
        ? 'engine'
        : track === 'steward'
          ? 'steward'
          : null;
  return department
    ? CAREER_TARGET_GROUPS.filter((g) => g.department === department)
    : CAREER_TARGET_GROUPS;
}

/** Deck officer ladder the roadmap engine can evaluate today, lowest first. */
const ROADMAP_LADDER: CredentialLevel[] = [
  'third_mate',
  'second_mate',
  'chief_mate',
  'master',
];

/** True for deck officer licenses, the ladder the roadmap engine covers. */
export function isDeckOfficerLicense(
  value: string | null | undefined
): boolean {
  return ROADMAP_LADDER.includes(value as CredentialLevel);
}

/**
 * True when the roadmap engine can build a step-by-step path: both licenses are
 * on the deck officer ladder and the goal is above the current license.
 */
export function hasDetailedRoadmap(
  current: string | null | undefined,
  target: string | null | undefined
): boolean {
  const from = ROADMAP_LADDER.indexOf(current as CredentialLevel);
  const to = ROADMAP_LADDER.indexOf(target as CredentialLevel);
  return from !== -1 && to > from;
}
