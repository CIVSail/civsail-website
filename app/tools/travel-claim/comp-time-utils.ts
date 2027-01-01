/**
 * Comp Time for Travel Calculation Utilities
 * Based on MSC HR Advisory 2014-1. Where the advisory leaves room, these are the rules Alec chose.
 *
 * KEY RULES:
 * - Normal duty hours: 0800-1630 every day, including weekends and holidays
 * - Creditable: travel OUTSIDE normal duty hours, and waits between legs up to the "usual waiting time"
 * - Use the first departure's time zone for the whole trip
 * - Meal periods: Deduct 30 min per 6 hours of travel, counted on each leg separately
 * - Masters/Chief Engineers: Deduct 1 hour per travel day, however many legs that day has
 * - Leave travel earns nothing
 * - Round down to 6-minute increments (0.1 hour)
 */

import {
  ItineraryLeg,
  CompTimeCalculation,
  StopReason,
  TravelerInfo,
  getUsualWaitingMinutes,
} from './types';

// ============================================
// CONSTANTS
// ============================================

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const MS_PER_MINUTE = 60 * 1000;

/** Normal duty day, in minutes from midnight (0800 to 1630) */
const DUTY_START = 8 * MINUTES_PER_HOUR;
const DUTY_END = 16.5 * MINUTES_PER_HOUR;

/** 6-minute increment for rounding */
const ROUNDING_INCREMENT_MINUTES = 6;

/** Stops where the mariner has arrived. Time there is not a wait for the next leg. */
const STAY_REASONS: StopReason[] = [
  'TDY_STATION',
  'FINAL_DESTINATION',
  'RETURNING_HOME',
  'LEAVE_ENROUTE',
];

const EMPTY_CALCULATION: CompTimeCalculation = {
  actualTravelTime: 0,
  dutyHours: 0,
  nonDutyHours: 0,
  nonCreditableTime: 0,
  compTimeRequested: 0,
  deductions: { mealPeriods: 0, excessiveWaiting: 0, leaveTravel: 0, masterChiefDeduction: 0 },
};

// ============================================
// TIME ZONE HELPERS
// ============================================

// A "moment" below is a real point in time, in milliseconds. NaN means a date, time or
// time zone is missing, and every comparison with NaN is false, so that travel counts as zero.

/** What a clock in the zone shows at a moment, in milliseconds as if that clock were in UTC */
function readClock(moment: number, zone: string): number {
  // Sweden writes dates as YYYY-MM-DD HH:MM:SS, which Date can read back
  const reading = new Date(moment).toLocaleString('sv-SE', { timeZone: zone });
  return Date.parse(`${reading.replace(' ', 'T')}Z`);
}

/** The moment when a clock in the zone shows this date and time */
function toMoment(date: string, time: string, zone: string): number {
  const wanted = Date.parse(`${date}T${time}Z`);
  if (Number.isNaN(wanted) || !zone) return NaN;
  const guess = 2 * wanted - readClock(wanted, zone);
  // Check again, because the guess can land on the other side of a daylight saving change
  return wanted + guess - readClock(guess, zone);
}

export const getDeparture = (leg: ItineraryLeg) =>
  toMoment(leg.departureDate, leg.departureTime, leg.departureTimezone);

export const getArrival = (leg: ItineraryLeg) =>
  toMoment(leg.arrivalDate, leg.arrivalTime, leg.arrivalTimezone);

/**
 * Convert a local date and time to the first departure's time zone
 * @returns YYYY-MM-DDTHH:MM, or an empty string when something is missing
 */
export function toTripClock(date: string, time: string, zone: string, tripZone: string): string {
  const moment = toMoment(date, time, zone);
  if (Number.isNaN(moment) || !tripZone) return '';
  return new Date(readClock(moment, tripZone)).toISOString().slice(0, 16);
}

// ============================================
// CALCULATION HELPERS
// ============================================

/** 0 when a time is missing or the times are out of order */
function minutesBetween(start: number, end: number): number {
  return end > start ? (end - start) / MS_PER_MINUTE : 0;
}

function overlap(start: number, end: number, from: number, to: number): number {
  return Math.max(0, Math.min(end, to) - Math.max(start, from));
}

/** Minutes in and out of duty hours on each day between two moments, on the trip's clock */
function splitByDay(start: number, end: number, tripZone: string) {
  const from = readClock(start, tripZone) / MS_PER_MINUTE;
  const to = readClock(end, tripZone) / MS_PER_MINUTE;
  const days: { day: number; duty: number; nonDuty: number }[] = [];
  for (let day = Math.floor(from / MINUTES_PER_DAY); day * MINUTES_PER_DAY < to; day++) {
    const midnight = day * MINUTES_PER_DAY;
    const duty = overlap(from, to, midnight + DUTY_START, midnight + DUTY_END);
    days.push({ day, duty, nonDuty: overlap(from, to, midnight, midnight + MINUTES_PER_DAY) - duty });
  }
  return days;
}

// ============================================
// MAIN CALCULATION FUNCTIONS
// ============================================

/**
 * Calculate the total travel time for a leg in hours
 */
export function calculateTotalTravelTime(leg: ItineraryLeg): number {
  return minutesBetween(getDeparture(leg), getArrival(leg)) / MINUTES_PER_HOUR;
}

/**
 * Hours spent at the stop between two legs
 */
export function calculateStopHours(before: ItineraryLeg, after: ItineraryLeg): number {
  return minutesBetween(getArrival(before), getDeparture(after)) / MINUTES_PER_HOUR;
}

/** Is the mariner waiting to travel on after this leg, rather than staying there? */
export function isWaitingStop(leg: ItineraryLeg): boolean {
  return !STAY_REASONS.includes(leg.reason);
}

/**
 * Calculate comp time for the whole trip
 *
 * @returns calculations: one per leg
 *          waits: the wait before each leg, or null when there is none
 *          totals: all legs and waits added together
 */
export function calculateAllCompTime(
  itinerary: ItineraryLeg[],
  traveler: Pick<TravelerInfo, 'isMasterOrChiefEngineer'>
): {
  calculations: CompTimeCalculation[];
  waits: (CompTimeCalculation | null)[];
  totals: CompTimeCalculation;
} {
  const tripZone = itinerary[0]?.departureTimezone;
  /** How much of each day's Master/Chief Engineer hour is already deducted, in minutes */
  const overtimeByDay = new Map<number, number>();

  /** Measure one stretch of the trip. Only the part from creditFrom to the end can earn comp time. */
  const measure = (
    start: number,
    creditFrom: number,
    end: number,
    mealMinutes: number,
    uncreditedAs: 'excessiveWaiting' | 'leaveTravel'
  ): CompTimeCalculation => {
    if (!tripZone || !(end > start)) return EMPTY_CALCULATION;

    const travel = minutesBetween(start, end);
    const duty = splitByDay(start, end, tripZone).reduce((total, d) => total + d.duty, 0);
    const creditDays = splitByDay(creditFrom, end, tripZone);
    const creditable =
      minutesBetween(creditFrom, end) - creditDays.reduce((total, d) => total + d.duty, 0);

    // Masters and Chief Engineers are already paid one hour of overtime each day
    let overtime = 0;
    if (traveler.isMasterOrChiefEngineer) {
      for (const { day, nonDuty } of creditDays) {
        const deducted = overtimeByDay.get(day) ?? 0;
        const deduct = Math.min(MINUTES_PER_HOUR - deducted, nonDuty, creditable - overtime);
        overtimeByDay.set(day, deducted + deduct);
        overtime += deduct;
      }
    }
    // Never deduct more than there is, so the form's columns still add up
    const meals = Math.min(mealMinutes, creditable - overtime);
    const uncredited = travel - duty - creditable;
    const remaining = creditable - overtime - meals;

    return {
      actualTravelTime: travel / MINUTES_PER_HOUR,
      dutyHours: duty / MINUTES_PER_HOUR,
      nonDutyHours: (travel - duty) / MINUTES_PER_HOUR,
      nonCreditableTime: (uncredited + overtime + meals) / MINUTES_PER_HOUR,
      compTimeRequested:
        (Math.floor(remaining / ROUNDING_INCREMENT_MINUTES) * ROUNDING_INCREMENT_MINUTES) /
        MINUTES_PER_HOUR,
      deductions: {
        ...EMPTY_CALCULATION.deductions,
        mealPeriods: meals / MINUTES_PER_HOUR,
        masterChiefDeduction: overtime / MINUTES_PER_HOUR,
        [uncreditedAs]: uncredited / MINUTES_PER_HOUR,
      },
    };
  };

  // Go in travel order, so each day's Master/Chief Engineer hour comes off that day's first travel
  const waits: (CompTimeCalculation | null)[] = [];
  const calculations = itinerary.map((leg, index) => {
    const departure = getDeparture(leg);
    const arrival = getArrival(leg);

    const previous = itinerary[index - 1];
    if (previous && isWaitingStop(previous) && calculateStopHours(previous, leg) > 0) {
      const waitStart = getArrival(previous);
      // The usual waiting time is counted back from the departure
      const usualWait =
        getUsualWaitingMinutes(leg.transport.type, leg.isInternational ?? false) * MS_PER_MINUTE;
      const creditFrom = Math.max(waitStart, departure - usualWait);
      waits.push(measure(waitStart, creditFrom, departure, 0, 'excessiveWaiting'));
    } else {
      waits.push(null);
    }

    const creditFrom = isTravelEligibleForCompTime(leg) ? departure : arrival;
    const mealMinutes = Math.floor(calculateTotalTravelTime(leg) / 6) * 30;
    return measure(departure, creditFrom, arrival, mealMinutes, 'leaveTravel');
  });

  const totals = [...calculations, ...waits].reduce<CompTimeCalculation>(
    (acc, calc) =>
      calc
        ? {
            actualTravelTime: acc.actualTravelTime + calc.actualTravelTime,
            dutyHours: acc.dutyHours + calc.dutyHours,
            nonDutyHours: acc.nonDutyHours + calc.nonDutyHours,
            nonCreditableTime: acc.nonCreditableTime + calc.nonCreditableTime,
            compTimeRequested: acc.compTimeRequested + calc.compTimeRequested,
            deductions: {
              mealPeriods: acc.deductions.mealPeriods + calc.deductions.mealPeriods,
              excessiveWaiting: acc.deductions.excessiveWaiting + calc.deductions.excessiveWaiting,
              leaveTravel: acc.deductions.leaveTravel + calc.deductions.leaveTravel,
              masterChiefDeduction:
                acc.deductions.masterChiefDeduction + calc.deductions.masterChiefDeduction,
            },
          }
        : acc,
    EMPTY_CALCULATION
  );
  // Adding tenths can give 0.9999
  totals.compTimeRequested = Math.round(totals.compTimeRequested * 10) / 10;

  return { calculations, waits, totals };
}

// ============================================
// FORMATTING HELPERS
// ============================================

/**
 * Format hours as "Xh Ym" display
 */
export function formatHoursDisplay(hours: number): string {
  const minutes = Math.round(hours * 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;

  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

/**
 * Format as decimal hours (e.g., "8.5")
 */
export function formatDecimalHours(hours: number): string {
  return hours.toFixed(1);
}

// ============================================
// VALIDATION HELPERS
// ============================================

/**
 * Check if travel is eligible for comp time
 * Some travel types are NOT eligible
 */
export function isTravelEligibleForCompTime(leg: ItineraryLeg): boolean {
  // Leave travel is not eligible
  if (leg.reason === 'LEAVE_ENROUTE') return false;

  return true;
}

/**
 * Validate that comp time request is timely
 * Must be submitted within 5 working days of travel completion
 */
export function validateCompTimeTimeliness(
  lastTravelDate: string,
  submissionDate: string
): { isValid: boolean; daysOverdue?: number } {
  const travel = new Date(lastTravelDate);
  const submission = new Date(submissionDate);

  // Calculate working days between dates (simplified - doesn't account for holidays)
  let workingDays = 0;
  const current = new Date(travel);

  while (current < submission) {
    current.setDate(current.getDate() + 1);
    const dayOfWeek = current.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      workingDays++;
    }
  }

  if (workingDays <= 5) {
    return { isValid: true };
  }

  return { isValid: false, daysOverdue: workingDays - 5 };
}
