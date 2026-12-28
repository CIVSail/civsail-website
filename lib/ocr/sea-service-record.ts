/**
 * @file sea-service-record.ts
 * @description Turn a sea service period read from a letter into a row the
 *              `sea_service` table accepts.
 *
 * @purpose Keep the mapping in one tested place, so the database's rules
 *          (allowed values, computed columns) don't silently reject saves.
 */

import type { ParsedServicePeriod } from '@/lib/utils/sea-service-parser';

/** Columns the OCR upload sets on a new `sea_service` row. */
export interface SeaServiceInsert {
  user_id: string;
  vessel_name: string;
  sign_on_date: string;
  sign_off_date: string;
  position_held: string;
  department: ParsedServicePeriod['department'];
  route: ParsedServicePeriod['route'];
  propulsion_type: ParsedServicePeriod['propulsionType'];
  grt: number | null;
  watchkeeping_days: number;
  supervised: boolean;
  source_doc_path: string | null;
  ocr_confidence: number;
  needs_manual_review: boolean;
  verified: boolean;
}

/** YYYY-MM-DD, the format Postgres `date` columns expect. */
function toDateString(date: Date): string {
  return date.toISOString().split('T')[0];
}

/**
 * Build the database row for one parsed service period.
 *
 * Notes on the sea_service table:
 * - `days_served` is calculated by the database from the sign-on and
 *   sign-off dates, so it is never sent.
 * - Department and route must be lowercase values the table allows. When the
 *   letter doesn't say, they stay null (unknown). The route in particular
 *   decides which credentials the time counts toward, so it is never guessed.
 * - `grt` must be positive, so a zero or missing tonnage is saved as null.
 *
 * @returns null when the period is missing its vessel or dates.
 */
export function buildSeaServiceRecord(
  period: ParsedServicePeriod,
  userId: string,
  storagePath: string | null
): SeaServiceInsert | null {
  if (!period.vesselName || !period.signOnDate || !period.signOffDate) {
    return null;
  }

  const grossTonnage =
    typeof period.grossTonnage === 'number' && period.grossTonnage > 0
      ? period.grossTonnage
      : null;

  return {
    user_id: userId,
    vessel_name: period.vesselName,
    sign_on_date: toDateString(period.signOnDate),
    sign_off_date: toDateString(period.signOffDate),
    position_held: period.position || 'Unknown',
    department: period.department ?? null,
    route: period.route ?? null,
    propulsion_type: period.propulsionType ?? null,
    grt: grossTonnage,
    watchkeeping_days: 0, // The mariner fills this in after review.
    supervised: false,
    source_doc_path: storagePath || null,
    ocr_confidence:
      period.confidence === 'high' ? 0.9 : period.confidence === 'medium' ? 0.7 : 0.5,
    needs_manual_review:
      period.confidence === 'low' ||
      period.validationFlags.some((flag) => flag.type === 'error'),
    verified: false, // Read by OCR, so the mariner must confirm it.
  };
}
