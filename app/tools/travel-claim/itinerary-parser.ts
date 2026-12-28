// app/tools/travel-claim/itinerary-parser.ts
/**
 * Parse itinerary legs from OCR text.
 */

import { calculateStopHours } from './comp-time-utils';
import { ItineraryLeg, LocationType, StopReason, TransportType } from './types';

/** Marks legs read from an uploaded itinerary, so removing the file can remove them */
export const UPLOADED_LEG_ID_PREFIX = 'leg-ocr-';

interface ParsedPoint {
  city: string;
  state?: string;
  date?: string;
  time?: string;
  flightInfo?: string;
}

export interface ParsedItineraryResult {
  legs: ItineraryLeg[];
  notes: string[];
  flightInfo?: string;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function toDateString(raw: string): string | undefined {
  const match = raw.match(/([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})/);
  if (!match) return undefined;
  const month = MONTHS[match[1].toLowerCase()];
  if (!month) return undefined;
  const day = Number.parseInt(match[2], 10);
  const year = Number.parseInt(match[3], 10);
  if (!day || !year) return undefined;
  return `${year}-${month.toString().padStart(2, '0')}-${day
    .toString()
    .padStart(2, '0')}`;
}

function toTimeString(raw: string): string | undefined {
  const match = raw.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return undefined;
  let hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hour < 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return `${hour.toString().padStart(2, '0')}:${minute
    .toString()
    .padStart(2, '0')}`;
}

function parseDateTimeLine(line: string): { date?: string; time?: string } {
  const date = toDateString(line);
  const time = toTimeString(line);
  return { date, time };
}

function extractTripDate(lines: string[]): string | undefined {
  for (const line of lines) {
    if (line.toLowerCase().includes('trip on')) {
      const date = toDateString(line);
      if (date) return date;
    }
  }
  return undefined;
}

function parseLocationLine(line: string): ParsedPoint | null {
  const match = line.match(/([A-Z][A-Z\s]+),\s*([A-Z]{2})/);
  if (!match) return null;
  const city = match[1].trim();
  const state = match[2].trim();
  return { city, state };
}

/**
 * Time zone for a U.S. state or territory. Empty when it isn't one, so the user is asked to
 * choose instead of getting a wrong guess overseas.
 *
 * shortcut: one zone per state, so places like Pensacola, FL are wrong. The Itinerary step asks
 * the user to check. Look up airports instead if that comes up often.
 */
function inferTimezone(state?: string): string {
  const stateZones: Record<string, string> = {
    AL: 'America/Chicago',
    AK: 'America/Anchorage',
    AZ: 'America/Phoenix',
    AR: 'America/Chicago',
    CA: 'America/Los_Angeles',
    CO: 'America/Denver',
    CT: 'America/New_York',
    DC: 'America/New_York',
    DE: 'America/New_York',
    FL: 'America/New_York',
    GA: 'America/New_York',
    GU: 'Pacific/Guam',
    HI: 'Pacific/Honolulu',
    IA: 'America/Chicago',
    ID: 'America/Denver',
    IL: 'America/Chicago',
    IN: 'America/New_York',
    KS: 'America/Chicago',
    KY: 'America/New_York',
    LA: 'America/Chicago',
    MA: 'America/New_York',
    MD: 'America/New_York',
    ME: 'America/New_York',
    MI: 'America/New_York',
    MN: 'America/Chicago',
    MO: 'America/Chicago',
    MS: 'America/Chicago',
    MT: 'America/Denver',
    NC: 'America/New_York',
    ND: 'America/Chicago',
    NE: 'America/Chicago',
    NH: 'America/New_York',
    NJ: 'America/New_York',
    NM: 'America/Denver',
    NV: 'America/Los_Angeles',
    NY: 'America/New_York',
    OH: 'America/New_York',
    OK: 'America/Chicago',
    OR: 'America/Los_Angeles',
    PA: 'America/New_York',
    PR: 'America/Puerto_Rico',
    RI: 'America/New_York',
    SC: 'America/New_York',
    SD: 'America/Chicago',
    TN: 'America/Chicago',
    TX: 'America/Chicago',
    UT: 'America/Denver',
    VA: 'America/New_York',
    VT: 'America/New_York',
    WA: 'America/Los_Angeles',
    WI: 'America/Chicago',
    WV: 'America/New_York',
    WY: 'America/Denver',
  };

  return (state && stateZones[state]) || '';
}

function inferTransportType(text: string): TransportType {
  const normalized = text.toLowerCase();
  if (normalized.includes('centrally billed') || normalized.includes('government')) {
    return 'govt-ticket-flight';
  }
  return 'commercial-flight-reimburse';
}

function extractFlightInfo(text: string): string | undefined {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const match = line.match(/Flight\s+([A-Za-z\s]+)\s+(\d{2,5})/i);
    if (match) {
      const airline = match[1].trim().replace(/\s+/g, ' ');
      const number = match[2].trim();
      return `${airline} ${number}`;
    }
  }

  return undefined;
}

function buildLeg(
  from: ParsedPoint,
  to: ParsedPoint,
  receiptIndex: number,
  legIndex: number,
  isLastLeg: boolean,
  transportType: TransportType
): ItineraryLeg {
  const fromDetails = from.state ? `${from.city}, ${from.state}` : from.city;
  const toDetails = to.state ? `${to.city}, ${to.state}` : to.city;
  const reason: StopReason = isLastLeg ? 'TDY_STATION' : 'LAYOVER';
  const departureTimezone = inferTimezone(from.state);
  const arrivalTimezone = inferTimezone(to.state);

  return {
    id: `${UPLOADED_LEG_ID_PREFIX}${Date.now()}-${receiptIndex}-${legIndex}`,
    from: { type: 'Airport' as LocationType, details: fromDetails },
    to: { type: 'Airport' as LocationType, details: toDetails },
    departureDate: from.date || '',
    departureTime: from.time || '',
    arrivalDate: to.date || '',
    arrivalTime: to.time || '',
    departureTimezone,
    arrivalTimezone,
    transport: { type: transportType },
    reason,
    isFlight: true,
    isInternational: false,
    flightInfo: from.flightInfo,
  };
}

export function parseItineraryFromOcrText(
  text: string,
  receiptIndex: number
): ParsedItineraryResult {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const points: ParsedPoint[] = [];
  const notes: string[] = [];
  let mode: 'departure' | 'arrival' | null = null;
  const tripDate = extractTripDate(lines);
  let nextFlight: string | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    // Itineraries print each flight number above its departure
    nextFlight = extractFlightInfo(line) ?? nextFlight;
    if (line.toUpperCase() === 'DEPARTURE') {
      mode = 'departure';
      continue;
    }
    if (line.toUpperCase() === 'ARRIVAL') {
      mode = 'arrival';
      continue;
    }

    if (mode) {
      const location = parseLocationLine(line);
      if (location) {
        const dateTimeLine = lines[i + 1] || '';
        const dateTime = parseDateTimeLine(dateTimeLine);
        if (!dateTime.date) {
          notes.push('Could not find departure/arrival date');
        }
        if (!dateTime.time) {
          notes.push('Could not find departure/arrival time');
        }
        points.push({
          ...location,
          date: dateTime.date,
          time: dateTime.time,
          flightInfo: mode === 'departure' ? nextFlight : undefined,
        });
        // Used once, so a flight whose number can't be read is left blank, not given the last one
        if (mode === 'departure') nextFlight = undefined;
        mode = null;
      }
    }
  }

  const transportType = inferTransportType(text);
  const flightInfo = extractFlightInfo(text);
  const legs: ItineraryLeg[] = [];
  for (let i = 0; i < points.length - 1; i += 2) {
    const from = { ...points[i] };
    const to = { ...points[i + 1] };
    if (!from || !to) continue;
    if (!from.date && tripDate && i === 0) {
      from.date = tripDate;
    }
    legs.push(
      buildLeg(
        from,
        to,
        receiptIndex,
        i / 2,
        i + 2 >= points.length,
        transportType
      )
    );
  }

  // A day or more between flights is time at a duty station, not a layover
  legs.slice(1).forEach((leg, i) => {
    if (calculateStopHours(legs[i], leg) >= 24) legs[i].reason = 'TDY_STATION';
  });

  return { legs, notes, flightInfo };
}
