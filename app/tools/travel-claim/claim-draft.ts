/**
 * Keeps an unfinished travel claim in the user's browser, so a reload or a closed tab
 * doesn't lose it. Uploaded documents and the DoD ID are never saved.
 *
 * shortcut: one draft per browser, and two open tabs overwrite each other. Upgrade when
 * drafts are saved to accounts.
 */

import { z } from 'zod';
import {
  LOCATION_OPTIONS,
  STOP_REASON_OPTIONS,
  TRANSPORT_OPTIONS,
  type TravelClaimForm,
} from './types';

const DRAFT_KEY = 'travel_claim_draft';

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

/** Returns false when the browser won't save it, such as when its storage is full or blocked. */
export function saveDraft(draft: Omit<ClaimDraft, 'savedAt'>): boolean {
  const { formData } = draft;
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        ...draft,
        savedAt: new Date().toISOString(),
        // Crews share computers, and anyone who uses this browser can read the draft
        formData: { ...formData, traveler: { ...formData.traveler, dodId: '' } },
      })
    );
    return true;
  } catch {
    return false;
  }
}

/** Returns null when there is no draft. Throws when there is one that can't be read. */
export function loadDraft(): ClaimDraft | null {
  let saved: string | null;
  try {
    saved = localStorage.getItem(DRAFT_KEY);
  } catch {
    return null; // The browser blocks storage, so there can't be a draft
  }
  return saved ? DraftSchema.parse(JSON.parse(saved)) : null;
}

export function deleteDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // The browser blocks storage, so there is nothing to delete
  }
}
