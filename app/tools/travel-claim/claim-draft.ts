/**
 * Saves an unfinished travel claim in the user's browser and, when they are signed in, in their
 * account. Uploaded documents and the DoD ID are never saved.
 *
 * savedAt also identifies a version of the draft, so a device can tell whether the draft in the
 * account is one it saved itself or a newer one from another device.
 *
 * shortcut: one draft per person, and guests with two open tabs overwrite their own draft.
 * Upgrade if people need several claims in progress.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  LOCATION_OPTIONS,
  STOP_REASON_OPTIONS,
  TRANSPORT_OPTIONS,
  type TravelClaimForm,
} from './types';

const DRAFT_KEY = 'travel_claim_draft';
/** Postgres error code for breaking a unique index */
const UNIQUE_VIOLATION = '23505';

/** One of a dropdown's values. Allows '', which is what "Select..." gives. */
const choice = <T extends string>(options: readonly { value: T }[]) =>
  z.custom<T>((value) => value === '' || options.some((option) => option.value === value));

const LocationSchema = z.object({
  type: choice(LOCATION_OPTIONS),
  details: z.string(),
  city: z.string().optional(),
  state: z.string().optional(),
});

const LegSchema = z.object({
  id: z.string(),
  from: LocationSchema,
  to: LocationSchema,
  departureDate: z.string(),
  departureTime: z.string(),
  arrivalDate: z.string(),
  arrivalTime: z.string(),
  departureTimezone: z.string(),
  arrivalTimezone: z.string(),
  transport: z.object({
    type: choice(TRANSPORT_OPTIONS),
    cost: z.number().optional(),
    paidWithGTCC: z.boolean().optional(),
    miles: z.number().optional(),
    baggageCost: z.number().optional(),
    baggagePaidWithGTCC: z.boolean().optional(),
    hasCheckedBags: z.boolean().optional(),
  }),
  reason: choice(STOP_REASON_OPTIONS),
  hadExtendedDelay: z.boolean().optional(),
  delayHotelCost: z.number().optional(),
  delayHotelPaidWithGTCC: z.boolean().optional(),
  isFlight: z.boolean().optional(),
  isInternational: z.boolean().optional(),
  flightInfo: z.string().optional(),
});

const ReceiptSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  vendor: z.string().optional(),
  amount: z.number().optional(),
  currency: z.string().optional(),
  date: z.string().optional(),
  dateRange: z.object({ start: z.string(), end: z.string() }).optional(),
  category: z.enum(['lodging', 'meal', 'ground_transport', 'baggage', 'other']).optional(),
  paidWithGTCC: z.boolean().optional(),
  location: z.string().optional(),
  confidence: z.number(),
  linkedLegId: z.string().nullish(),
  duplicateOf: z.string().nullish(),
  notes: z.array(z.string()).optional(),
});

// Fields missing here are dropped from drafts, so add new form fields here too.
const FormSchema = z.object({
  traveler: z.object({
    firstName: z.string(),
    middleInitial: z.string(),
    lastName: z.string(),
    // "Select..." makes the grade NaN, which JSON saves as null
    grade: z.number().catch(NaN),
    position: z.string(),
    dodId: z.string(),
    email: z.string(),
    phone: z.string(),
    street: z.string(),
    city: z.string(),
    state: z.string(),
    zip: z.string(),
    isMasterOrChiefEngineer: z.boolean(),
    workSchedule: z.string(),
  }),
  tripStart: LocationSchema,
  tripEnd: LocationSchema,
  authorizationNumber: z.string(),
  travelOrdersIssued: z.boolean(),
  transportationExplanation: z.string().optional(),
  purpose: z.string(),
  customPurpose: z.string().optional(),
  travelType: z.enum(['CONUS', 'OCONUS']),
  receivedAdvance: z.boolean(),
  advanceAmount: z.number().optional(),
  itinerary: z.array(LegSchema),
  additionalExpenses: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      description: z.string(),
      amount: z.number(),
      paidWithGTCC: z.boolean(),
    })
  ),
  receipts: z.array(ReceiptSchema).optional(),
  ordersFileName: z.string().optional(),
  itineraryFileName: z.string().optional(),
}) satisfies z.ZodType<TravelClaimForm>;

const StepSchema = z.enum(['intake', 'overview', 'itinerary', 'expenses', 'comptime', 'review']);

const DraftSchema = z.object({
  savedAt: z.iso.datetime(),
  currentStep: StepSchema,
  completedSteps: z.array(StepSchema),
  intakeMode: z.enum(['ocr', 'manual']).nullable(),
  formData: FormSchema,
});

export type ClaimDraft = z.infer<typeof DraftSchema>;

const BrowserDraftSchema = DraftSchema.extend({
  /** savedAt of each version this browser may have put in the account */
  accountVersions: z.array(z.string()).default([]),
});

export type BrowserDraft = z.infer<typeof BrowserDraftSchema>;

/** Dates the draft and takes out what must not be saved. */
export function createDraft(answers: Omit<ClaimDraft, 'savedAt'>): ClaimDraft {
  const { formData } = answers;
  return {
    ...answers,
    savedAt: new Date().toISOString(),
    // Crews share computers, and anyone who uses this browser can read the draft
    formData: { ...formData, traveler: { ...formData.traveler, dodId: '' } },
  };
}

// ============================================
// IN THE BROWSER
// ============================================

/** Returns false when the browser won't save it, such as when its storage is full or blocked. */
export function saveBrowserDraft(draft: ClaimDraft, accountVersions: string[]): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, accountVersions }));
    return true;
  } catch {
    return false;
  }
}

/** Returns null when there is no draft. Throws when there is one that can't be read. */
export function loadBrowserDraft(): BrowserDraft | null {
  let saved: string | null;
  try {
    saved = localStorage.getItem(DRAFT_KEY);
  } catch {
    return null; // The browser blocks storage, so there can't be a draft
  }
  return saved ? BrowserDraftSchema.parse(JSON.parse(saved)) : null;
}

export function deleteBrowserDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // The browser blocks storage, so there is nothing to delete
  }
}

// ============================================
// IN THE ACCOUNT
// ============================================

// Ship WiFi can leave a request hanging, so give up and keep the copy in the browser
const requestTimeout = () => AbortSignal.timeout(10_000);

/** Returns null when there is no draft, or 'unreadable' when there is one that can't be read. */
export async function loadAccountDraft(
  supabase: SupabaseClient,
  userId: string
): Promise<ClaimDraft | 'unreadable' | null> {
  const { data, error } = await supabase
    .from('travel_claims')
    .select('form_data')
    .eq('user_id', userId)
    .eq('status', 'draft')
    .abortSignal(requestTimeout())
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const parsed = DraftSchema.safeParse(data.form_data);
  return parsed.success ? parsed.data : 'unreadable';
}

/**
 * Replaces the account's draft if it is one of knownVersions, or adds one if there is none.
 * Returns 'conflict' when another device saved a different draft, which is left alone.
 */
export async function saveAccountDraft(
  supabase: SupabaseClient,
  userId: string,
  draft: ClaimDraft,
  knownVersions: string[]
): Promise<'saved' | 'conflict'> {
  const updated = await supabase
    .from('travel_claims')
    .update({ form_data: draft })
    .eq('user_id', userId)
    .eq('status', 'draft')
    .in('form_data->>savedAt', knownVersions)
    .select('id')
    .abortSignal(requestTimeout());
  if (updated.error) throw updated.error;
  if (updated.data.length > 0) return 'saved';

  const { error } = await supabase
    .from('travel_claims')
    .insert({ user_id: userId, form_data: draft })
    .abortSignal(requestTimeout());
  // The database allows one draft per user, so this one belongs to another device
  if (error?.code === UNIQUE_VIOLATION) return 'conflict';
  if (error) throw error;
  return 'saved';
}

/** Deletes the account's draft. With knownVersions, leaves a draft from another device alone. */
export async function deleteAccountDraft(
  supabase: SupabaseClient,
  userId: string,
  knownVersions?: string[]
): Promise<void> {
  let request = supabase
    .from('travel_claims')
    .delete()
    .eq('user_id', userId)
    .eq('status', 'draft');
  if (knownVersions) request = request.in('form_data->>savedAt', knownVersions);
  const { error } = await request.abortSignal(requestTimeout());
  if (error) throw error;
}

// ============================================
// FINAL CLAIMS
// ============================================

export interface FinalClaim {
  id: string;
  /** Where the PDF is in the documents storage */
  packagePath: string;
  finalizedAt: string;
  /** Null when the saved answers can't be read. The PDF still works. */
  answers: ClaimDraft | null;
}

/** Adds the read-only record of a finished claim. The database refuses any change to it. */
export async function saveFinalClaim(
  supabase: SupabaseClient,
  userId: string,
  draft: ClaimDraft,
  packagePath: string
): Promise<void> {
  const { error } = await supabase
    .from('travel_claims')
    .insert({ user_id: userId, status: 'final', form_data: draft, package_path: packagePath })
    .abortSignal(requestTimeout());
  if (error) throw error;
}

export async function loadFinalClaims(
  supabase: SupabaseClient,
  userId: string
): Promise<FinalClaim[]> {
  const { data, error } = await supabase
    .from('travel_claims')
    .select('id, package_path, created_at, form_data')
    .eq('user_id', userId)
    .eq('status', 'final')
    .order('created_at', { ascending: false })
    .abortSignal(requestTimeout());
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    packagePath: row.package_path,
    finalizedAt: row.created_at,
    answers: DraftSchema.safeParse(row.form_data).data ?? null,
  }));
}

/** Starts a draft from a final claim. Returns 'conflict' when the account already has a draft. */
export function copyToDraft(supabase: SupabaseClient, userId: string, answers: ClaimDraft) {
  const { completedSteps, intakeMode, formData } = answers;
  const draft = createDraft({ currentStep: 'overview', completedSteps, intakeMode, formData });
  return saveAccountDraft(supabase, userId, draft, []);
}

/** Deletes a final claim, then its PDF, which the database keeps locked until the claim is gone. */
export async function deleteFinalClaim(supabase: SupabaseClient, claim: FinalClaim): Promise<void> {
  const { error } = await supabase
    .from('travel_claims')
    .delete()
    .eq('id', claim.id)
    .abortSignal(requestTimeout());
  if (error) throw error;
  const { error: fileError } = await supabase.storage.from('documents').remove([claim.packagePath]);
  if (fileError) throw fileError;
}

/** True when the browser's draft has everything in the account's draft, plus later changes. */
export function continuesAccountDraft(browser: BrowserDraft, account: ClaimDraft): boolean {
  return [browser.savedAt, ...browser.accountVersions].includes(account.savedAt);
}
