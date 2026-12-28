/**
 * @file UrgentItems.tsx
 * @description "Needs attention" box shown above every dashboard tab.
 *
 * @purpose The onboarding & dashboard brief asks for urgent items, such as an
 *          approaching medical or credential expiration, to have a clearly
 *          visible place. A mariner can't sail on an expired MMC or medical
 *          certificate, and renewals (physicals, NMC processing) take months,
 *          so these must not be buried in the Personal Info tab.
 *
 * Uses the same cutoffs as the badges in Personal Info (calculateExpiration):
 * expired, or "urgent" = 120 days or fewer. Items with no date are left out:
 * a missing date isn't an emergency, and the Personal Info tab already shows it.
 *
 * @example
 * <UrgentItems profile={profile} onReview={() => setActiveTab('info')} />
 */
'use client';

import type { ExpirationInfo, Profile } from '@/types/database';
import { calculateExpiration } from '@/lib/utils/dates';

/** The expiration dates tracked on the profile, with their display names. */
const TRACKED_DATES = [
  { field: 'mmc_exp', label: 'MMC' },
  { field: 'medical_exp', label: 'Medical Certificate' },
  { field: 'passport_exp', label: 'Passport' },
  { field: 'twic_exp', label: 'TWIC' },
  { field: 'license_exp', label: "Driver's License" },
] as const;

export interface UrgentItem {
  label: string;
  info: ExpirationInfo;
}

/**
 * Expired or soon-to-expire items, soonest (or most overdue) first.
 */
export function findUrgentItems(
  profile: Pick<Profile, (typeof TRACKED_DATES)[number]['field']>
): UrgentItem[] {
  return TRACKED_DATES.flatMap(({ field, label }) => {
    const date = profile[field];
    if (!date) return [];
    const info = calculateExpiration(date);
    return info.status === 'expired' || info.status === 'urgent'
      ? [{ label, info }]
      : [];
  }).sort((a, b) => a.info.daysRemaining - b.info.daysRemaining);
}

interface UrgentItemsProps {
  profile: Pick<Profile, (typeof TRACKED_DATES)[number]['field']>;
  /** Opens the place where the user can update these dates. */
  onReview: () => void;
}

export default function UrgentItems({ profile, onReview }: UrgentItemsProps) {
  const items = findUrgentItems(profile);
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="urgent-items-heading"
      className="mb-6 rounded-2xl border-2 border-red-200 bg-red-50 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="urgent-items-heading"
            className="text-lg font-semibold text-red-900"
          >
            ⚠️ Needs attention
          </h2>
          <p className="text-sm text-red-800">
            Renewals can take months, so start early.
          </p>
        </div>
        <button
          type="button"
          onClick={onReview}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Review dates
        </button>
      </div>

      <ul className="mt-4 space-y-2">
        {items.map(({ label, info }) => (
          <li
            key={label}
            className="flex items-center justify-between rounded-lg bg-white px-4 py-3"
          >
            <span className="font-medium text-gray-900">{label}</span>
            <span
              className={`text-sm font-semibold ${
                info.status === 'expired' ? 'text-red-800' : 'text-red-700'
              }`}
            >
              {info.status === 'expired' ? '⛔ ' : '⏳ '}
              {info.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
