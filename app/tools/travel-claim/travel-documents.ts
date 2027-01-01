/**
 * What we read from uploaded orders, itineraries and receipts, and how it goes into the claim.
 * The server asks OpenAI for these fields. The page turns them into form values.
 */

import { z } from 'zod';
import { calculateStopHours } from './comp-time-utils';
import {
  ItineraryLeg,
  PURPOSE_OPTIONS,
  ReceiptItem,
  TIMEZONE_OPTIONS,
  TravelClaimForm,
} from './types';

/** Vercel refuses requests over 4.5 MB */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Marks legs read from an uploaded itinerary, so removing the file can remove them */
export const UPLOADED_LEG_ID_PREFIX = 'leg-ocr-';

// The year must start with 20, or 11/15/2026 can come back as 1115-11-26
const date = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .nullable()
  .describe('YYYY-MM-DD');
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable();

const PlaceSchema = z.object({
  city: z.string().describe('City with its state or country, such as "Dallas, TX" or "Naples, Italy"'),
  country: z
    .string()
    .nullable()
    .describe('Two-letter country code. Use US for U.S. states and territories, including Guam'),
  date,
  time: time.describe('Local time as printed, in 24-hour form'),
  timezone: z
    .enum(TIMEZONE_OPTIONS.map((option) => option.value))
    .nullable()
    .describe(
      `Zone that keeps the same local time as this airport all year, or null if none does. ${TIMEZONE_OPTIONS.map(
        (option) => `${option.value}: ${option.label}`
      ).join('; ')}`
    ),
});

export const DOCUMENT_SCHEMAS = {
  orders: z.object({
    orderNumber: z.string().nullable().describe('Travel order or authorization number'),
    firstName: z.string().nullable(),
    middleInitial: z.string().nullable(),
    lastName: z.string().nullable(),
    grade: z.int().min(1).max(15).nullable().describe('GS pay grade'),
    purpose: z
      .enum(PURPOSE_OPTIONS.filter((option) => option !== 'Other'))
      .nullable()
      .describe('Closest match to the purpose of travel, or null if none fits'),
    travelType: z.enum(['CONUS', 'OCONUS']).nullable(),
    from: z.string().nullable().describe('Where the travel starts'),
    to: z.string().nullable().describe('Where the traveler is ordered to go'),
  }),
  itinerary: z.object({
    flights: z.array(
      z.object({
        flight: z.string().nullable().describe('Airline and flight number, such as "Delta 1421"'),
        departure: PlaceSchema,
        arrival: PlaceSchema,
      })
    ),
    // Quoting the words first makes the answer below reliable
    payment: z
      .string()
      .nullable()
      .describe('The words that say how the ticket was paid or billed, exactly as printed'),
    isGovernmentPaid: z
      .boolean()
      .describe(
        'True if those words say the government paid, such as "Centrally billed account", CBA or GTR'
      ),
  }),
  receipt: z.object({
    vendor: z.string().nullable(),
    total: z.number().nullable().describe('Full amount paid, including tax and tip'),
    currency: z.string().nullable().describe('Three-letter code, such as USD'),
    date: date.describe('YYYY-MM-DD. Date of purchase, or of check-out for lodging'),
    stayStart: date.describe('YYYY-MM-DD. First day of a hotel stay or rental, otherwise null'),
    stayEnd: date.describe('YYYY-MM-DD. Last day of a hotel stay or rental, otherwise null'),
    category: z.enum(['lodging', 'meal', 'ground_transport', 'baggage', 'other']).nullable(),
    // Quoting the words first makes the answer below reliable
    payment: z
      .string()
      .nullable()
      .describe('The words that say how it was paid, exactly as printed, without card numbers'),
    paidWithGTCC: z
      .boolean()
      .describe(
        'True only if those words name a government travel card (GTCC). A card brand alone, such as Visa, is not enough'
      ),
    isHardToRead: z.boolean().describe('True if any value above may be wrong'),
  }),
};

export type DocumentKind = keyof typeof DOCUMENT_SCHEMAS;
export type DocumentFields<K extends DocumentKind> = z.infer<(typeof DOCUMENT_SCHEMAS)[K]>;

/** False when nothing useful was found, such as a blurry photo or the wrong document */
export function hasUsefulFields(fields: DocumentFields<DocumentKind>): boolean {
  if ('flights' in fields) return fields.flights.length > 0;
  if ('total' in fields) return fields.total !== null || fields.vendor !== null;
  return Object.values(fields).some((value) => value !== null);
}

/** Fills in what the orders say. Names the mariner already has stay as they are. */
export function applyOrders(form: TravelClaimForm, orders: DocumentFields<'orders'>): TravelClaimForm {
  const { traveler } = form;
  return {
    ...form,
    authorizationNumber: orders.orderNumber ?? form.authorizationNumber,
    purpose: orders.purpose ?? form.purpose,
    travelType: orders.travelType ?? form.travelType,
    traveler: {
      ...traveler,
      firstName: traveler.firstName || (orders.firstName ?? ''),
      middleInitial: traveler.middleInitial || (orders.middleInitial?.charAt(0) ?? ''),
      lastName: traveler.lastName || (orders.lastName ?? ''),
      grade: orders.grade ?? traveler.grade,
    },
  };
}

export function toItineraryLegs(itinerary: DocumentFields<'itinerary'>): ItineraryLeg[] {
  const now = Date.now();
  const legs = itinerary.flights.map(({ flight, departure, arrival }, index): ItineraryLeg => ({
    id: `${UPLOADED_LEG_ID_PREFIX}${now}-${index}`,
    from: { type: 'Airport', details: departure.city },
    to: { type: 'Airport', details: arrival.city },
    departureDate: departure.date ?? '',
    departureTime: departure.time ?? '',
    arrivalDate: arrival.date ?? '',
    arrivalTime: arrival.time ?? '',
    // Left empty when unknown, so the mariner is asked instead of getting a wrong guess
    departureTimezone: departure.timezone ?? '',
    arrivalTimezone: arrival.timezone ?? '',
    transport: {
      type: itinerary.isGovernmentPaid ? 'govt-ticket-flight' : 'commercial-flight-reimburse',
    },
    reason: index === itinerary.flights.length - 1 ? 'TDY_STATION' : 'LAYOVER',
    isFlight: true,
    isInternational: Boolean(
      departure.country && arrival.country && departure.country !== arrival.country
    ),
    flightInfo: flight ?? undefined,
  }));

  // A day or more between flights is time at a duty station, not a layover
  legs.slice(1).forEach((leg, i) => {
    if (calculateStopHours(legs[i], leg) >= 24) legs[i].reason = 'TDY_STATION';
  });

  return legs;
}

export function toReceiptItem(
  receipt: DocumentFields<'receipt'>,
  id: string,
  fileName: string,
  otherReceipts: ReceiptItem[],
  itinerary: ItineraryLeg[]
): ReceiptItem {
  const { vendor, total, currency, stayStart, stayEnd } = receipt;
  const duplicate = otherReceipts.find(
    (other) =>
      vendor && total !== null && receipt.date &&
      other.vendor === vendor && other.amount === total && other.date === receipt.date
  );
  const linkedLeg =
    stayStart && stayEnd
      ? itinerary.find((leg) => leg.departureDate >= stayStart && leg.departureDate <= stayEnd)
      : undefined;

  return {
    id,
    fileName,
    vendor: vendor ?? undefined,
    amount: total ?? undefined,
    // Only kept when it isn't dollars, because the claim is paid in dollars
    currency: currency && currency !== 'USD' ? currency : undefined,
    date: receipt.date ?? undefined,
    dateRange: stayStart && stayEnd ? { start: stayStart, end: stayEnd } : undefined,
    category: receipt.category ?? undefined,
    paidWithGTCC: receipt.paidWithGTCC,
    // Under 0.75 asks the mariner to confirm it
    confidence: receipt.isHardToRead || total === null || !receipt.date ? 0.5 : 1,
    linkedLegId: linkedLeg?.id ?? null,
    duplicateOf: duplicate?.fileName ?? null,
  };
}
