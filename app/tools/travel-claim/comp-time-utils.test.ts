/**
 * Checks the comp time rules. Run with: npm test
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calculateAllCompTime,
  calculateTotalTravelTime,
  formatHoursDisplay,
} from './comp-time-utils';
import { parseItineraryFromOcrText } from './itinerary-parser';
import type { ItineraryLeg } from './types';

const EASTERN = 'America/New_York';
const CENTRAL = 'America/Chicago';
const PACIFIC = 'America/Los_Angeles';

let nextId = 1;

/** leg('2026-11-15 08:00', EASTERN, '2026-11-15 10:30', CENTRAL) */
function leg(
  departure: string,
  departureTimezone: string,
  arrival: string,
  arrivalTimezone: string,
  extra: Partial<ItineraryLeg> = {}
): ItineraryLeg {
  const [departureDate, departureTime] = departure.split(' ');
  const [arrivalDate, arrivalTime] = arrival.split(' ');
  return {
    id: `leg-${nextId++}`,
    from: { type: 'Airport', details: 'From' },
    to: { type: 'Airport', details: 'To' },
    departureDate,
    departureTime,
    departureTimezone,
    arrivalDate,
    arrivalTime,
    arrivalTimezone,
    transport: { type: 'govt-ticket-flight' },
    reason: 'LAYOVER',
    ...extra,
  };
}

const compTime = (legs: ItineraryLeg[], isMasterOrChiefEngineer = false) =>
  calculateAllCompTime(legs, { isMasterOrChiefEngineer });

const requested = (legs: ItineraryLeg[], isMasterOrChiefEngineer = false) =>
  compTime(legs, isMasterOrChiefEngineer).totals.compTimeRequested;

/** Two one-hour evening flights in one zone, with a wait between them that starts at 1800 */
const connection = (nextDeparture: string, nextArrival: string, next: Partial<ItineraryLeg> = {}) => [
  leg('2026-11-16 17:00', EASTERN, '2026-11-16 18:00', EASTERN),
  leg(`2026-11-16 ${nextDeparture}`, EASTERN, `2026-11-16 ${nextArrival}`, EASTERN, next),
];

test("the brief's San Diego trip is 8.5 hours, all inside duty hours", () => {
  // The answer must not depend on the time zone of the mariner's own computer
  const computerZone = process.env.TZ;
  for (const zone of [EASTERN, 'Pacific/Honolulu', 'Asia/Tokyo']) {
    process.env.TZ = zone;
    const { totals } = compTime([
      leg('2026-11-15 08:00', EASTERN, '2026-11-15 10:30', CENTRAL),
      leg('2026-11-15 12:00', CENTRAL, '2026-11-15 13:30', PACIFIC),
    ]);
    assert.equal(totals.actualTravelTime, 8.5, zone);
    assert.equal(totals.dutyHours, 8.5, zone);
    assert.equal(totals.compTimeRequested, 0, zone);
  }
  if (computerZone === undefined) delete process.env.TZ;
  else process.env.TZ = computerZone;
});

test('travel outside 0800-1630 counts, less 30 minutes per 6 hours of each leg', () => {
  // 1700 to midnight Eastern is 7 hours
  assert.equal(requested([leg('2026-11-16 17:00', EASTERN, '2026-11-16 21:00', PACIFIC)]), 6.5);
  // Two 5-hour legs have no meal deduction, because meals are counted on each leg separately
  assert.equal(
    requested([
      leg('2026-11-16 00:00', EASTERN, '2026-11-16 05:00', EASTERN, { reason: 'TDY_STATION' }),
      leg('2026-11-16 18:00', EASTERN, '2026-11-16 23:00', EASTERN),
    ]),
    10
  );
});

test('duty hours apply on weekends and holidays', () => {
  assert.equal(requested([leg('2026-12-25 10:00', EASTERN, '2026-12-25 14:00', EASTERN)]), 0);
  assert.equal(requested([leg('2026-11-14 07:00', EASTERN, '2026-11-14 17:30', EASTERN)]), 1.5);
});

test('waits count up to 2 hours domestic, 3 hours international, 1 hour for trains and buses', () => {
  // Each case adds the two 1-hour flights
  assert.equal(requested(connection('19:30', '20:30')), 3.5);
  assert.equal(requested(connection('22:00', '23:00')), 4);
  assert.equal(requested(connection('22:00', '23:00', { isInternational: true })), 5);
  assert.equal(
    requested(connection('22:00', '23:00', { transport: { type: 'commercial-train-reimburse' } })),
    3
  );
  assert.equal(requested(connection('22:00', '23:00', { transport: { type: 'taxi-uber' } })), 2);

  const { waits } = compTime(connection('22:00', '23:00'));
  assert.equal(waits[0], null);
  assert.equal(waits[1]?.actualTravelTime, 4);
  assert.equal(waits[1]?.nonCreditableTime, 2);
});

test('a long wait counts the hours just before departure', () => {
  // 1200 to 1800: the counted hours are 1600 to 1800, and half an hour of that is duty time
  const { waits } = compTime([
    leg('2026-11-16 11:00', EASTERN, '2026-11-16 12:00', EASTERN),
    leg('2026-11-16 18:00', EASTERN, '2026-11-16 19:00', EASTERN),
  ]);
  assert.equal(waits[1]?.compTimeRequested, 1.5);
  assert.equal(waits[1]?.dutyHours, 4.5);
});

test('time at a duty station is not a wait', () => {
  const { totals, waits } = compTime([
    leg('2026-11-16 17:00', EASTERN, '2026-11-16 18:00', EASTERN, { reason: 'TDY_STATION' }),
    leg('2026-11-20 17:00', EASTERN, '2026-11-20 18:00', EASTERN),
  ]);
  assert.equal(waits[1], null);
  assert.equal(totals.actualTravelTime, 2);
  assert.equal(totals.compTimeRequested, 2);
});

test('Masters and Chief Engineers lose 1 hour per travel day, not per leg', () => {
  // 3.5 hours over two flights and a wait, all on one day
  assert.equal(requested(connection('19:30', '20:30'), true), 2.5);
  // 2200 to 0400 is one leg over two days: 6 hours, less a meal, less 2 hours
  const overnight = [leg('2026-11-16 22:00', EASTERN, '2026-11-17 04:00', EASTERN)];
  assert.equal(requested(overnight), 5.5);
  assert.equal(requested(overnight, true), 3.5);
  // A day spent inside duty hours has nothing to deduct from, and must not cost the next day
  const dutyDayFirst = [
    leg('2026-11-16 09:00', EASTERN, '2026-11-16 11:00', EASTERN, { reason: 'TDY_STATION' }),
    leg('2026-11-17 18:00', EASTERN, '2026-11-17 21:00', EASTERN),
  ];
  assert.equal(requested(dutyDayFirst, true), 2);
});

test('the overtime hour is never more than the time travelled', () => {
  // Clocks skip from 0200 to 0300 on Mar 8, 2026, so 0130 to 0315 is only 45 minutes
  const { totals } = compTime([leg('2026-03-08 01:30', EASTERN, '2026-03-08 03:15', EASTERN)], true);
  assert.equal(totals.deductions.masterChiefDeduction, 0.75);
  assert.equal(totals.deductions.mealPeriods, 0);
  assert.equal(totals.compTimeRequested, 0);
});

test('leave travel earns nothing', () => {
  const { totals } = compTime([
    leg('2026-11-16 17:00', EASTERN, '2026-11-16 20:00', EASTERN, { reason: 'LEAVE_ENROUTE' }),
    leg('2026-11-23 17:00', EASTERN, '2026-11-23 18:00', EASTERN),
  ]);
  assert.equal(totals.actualTravelTime, 4);
  assert.equal(totals.compTimeRequested, 1);
});

test("the first departure's time zone is used for the whole trip", () => {
  // The flight home leaves at 0600 Pacific, which is 0900 Eastern, so 5 hours are duty time
  const { calculations } = compTime([
    leg('2026-11-16 09:00', EASTERN, '2026-11-16 11:00', PACIFIC, { reason: 'TDY_STATION' }),
    leg('2026-11-20 06:00', PACIFIC, '2026-11-20 14:00', EASTERN),
  ]);
  assert.equal(calculations[1].actualTravelTime, 5);
  assert.equal(calculations[1].compTimeRequested, 0);
});

test('daylight saving time is included', () => {
  const hours = (...args: Parameters<typeof leg>) => calculateTotalTravelTime(leg(...args));
  // Clocks go back on Nov 1 and forward on Mar 8, 2026
  assert.equal(hours('2026-11-01 00:00', EASTERN, '2026-11-01 06:00', EASTERN), 7);
  assert.equal(hours('2026-03-08 00:00', EASTERN, '2026-03-08 06:00', EASTERN), 5);
  // Arizona and Guam stay on the same time all year
  assert.equal(hours('2026-07-10 12:00', 'America/Phoenix', '2026-07-10 19:00', EASTERN), 4);
  assert.equal(hours('2026-12-10 12:00', 'America/Phoenix', '2026-12-10 19:00', EASTERN), 5);
  assert.equal(hours('2026-07-10 08:00', 'Pacific/Guam', '2026-07-09 21:00', EASTERN), 3);
});

test('comp time is rounded down to 6 minutes', () => {
  assert.equal(requested([leg('2026-11-16 17:00', EASTERN, '2026-11-16 18:47', EASTERN)]), 1.7);
  // 0.7 + 0.1 + 0.2 is slightly under 1 in floating point
  assert.equal(formatHoursDisplay(0.7 + 0.1 + 0.2), '1h');
});

test('missing or reversed times count as zero', () => {
  const reversed = leg('2026-11-16 20:00', EASTERN, '2026-11-16 18:00', EASTERN);
  const noTime = { ...reversed, arrivalTime: '' };
  const noZone = leg('2026-11-16 18:00', EASTERN, '2026-11-16 20:00', '');
  for (const bad of [reversed, noTime, noZone]) {
    assert.equal(requested([bad]), 0);
    assert.equal(calculateTotalTravelTime(bad), 0);
  }
  // One bad leg doesn't stop the others from counting
  const good = leg('2026-11-16 21:00', EASTERN, '2026-11-16 22:00', EASTERN);
  assert.equal(requested([noTime, good]), 1);
  assert.deepEqual(compTime([]).calculations, []);
});

test('an uploaded itinerary gets its own flight numbers, zones and stops', () => {
  const stop = (heading: string, city: string, time: string) => [heading, city, time];
  const { legs } = parseItineraryFromOcrText(
    [
      'Flight Sample Air 1421',
      ...stop('DEPARTURE', 'BALTIMORE, MD', 'Sun, Nov 15, 2026 8:00 AM'),
      ...stop('ARRIVAL', 'DALLAS, TX', 'Sun, Nov 15, 2026 10:30 AM'),
      'Flight Sample Air 2210',
      ...stop('DEPARTURE', 'DALLAS, TX', 'Sun, Nov 15, 2026 12:00 PM'),
      ...stop('ARRIVAL', 'PHOENIX, AZ', 'Sun, Nov 15, 2026 1:30 PM'),
      // No flight number was read for this one
      ...stop('DEPARTURE', 'PHOENIX, AZ', 'Fri, Nov 20, 2026 9:00 AM'),
      ...stop('ARRIVAL', 'TOKYO, JP', 'Sat, Nov 21, 2026 5:00 PM'),
    ].join('\n'),
    0
  );
  assert.deepEqual(
    legs.map((l) => l.flightInfo),
    ['Sample Air 1421', 'Sample Air 2210', undefined]
  );
  assert.deepEqual(
    legs.map((l) => l.arrivalTimezone),
    [CENTRAL, 'America/Phoenix', '']
  );
  // Five days in Phoenix is a duty station, not a layover
  assert.deepEqual(
    legs.map((l) => l.reason),
    ['LAYOVER', 'TDY_STATION', 'TDY_STATION']
  );
});
