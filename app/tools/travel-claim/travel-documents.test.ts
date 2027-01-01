/**
 * Checks how fields read from documents go into the claim. Run with: npm test
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyOrders,
  DOCUMENT_SCHEMAS,
  DocumentFields,
  hasUsefulFields,
  toItineraryLegs,
  toReceiptItem,
} from './travel-documents';
import type { TravelClaimForm } from './types';

type Place = DocumentFields<'itinerary'>['flights'][number]['departure'];
type Receipt = DocumentFields<'receipt'>;

const place = (city: string, date: string, time: string, timezone: string | null, country = 'US') =>
  ({ city, country, date, time, timezone }) as Place;

const taxi: Receipt = {
  vendor: 'Harbor Sample Taxi',
  total: 42,
  currency: 'USD',
  date: '2026-11-15',
  stayStart: null,
  stayEnd: null,
  category: 'ground_transport',
  payment: 'Paid by personal card',
  paidWithGTCC: false,
  isHardToRead: false,
};

test('flights become legs with their own numbers, zones and stops', () => {
  const legs = toItineraryLegs({
    payment: 'Centrally billed account',
    isGovernmentPaid: true,
    flights: [
      {
        flight: 'Sample Air 1421',
        departure: place('Baltimore, MD', '2026-11-15', '08:00', 'America/New_York'),
        arrival: place('Dallas, TX', '2026-11-15', '10:30', 'America/Chicago'),
      },
      {
        flight: 'Sample Air 2210',
        departure: place('Dallas, TX', '2026-11-15', '12:00', 'America/Chicago'),
        arrival: place('Phoenix, AZ', '2026-11-15', '13:30', 'America/Phoenix'),
      },
      {
        flight: null,
        departure: place('Phoenix, AZ', '2026-11-20', '09:00', 'America/Phoenix'),
        arrival: place('Unknown, XX', '2026-11-21', '17:00', null, 'XX'),
      },
    ],
  });
  assert.deepEqual(legs.map((leg) => leg.flightInfo), ['Sample Air 1421', 'Sample Air 2210', undefined]);
  assert.deepEqual(legs.map((leg) => leg.arrivalTimezone), ['America/Chicago', 'America/Phoenix', '']);
  assert.deepEqual(legs.map((leg) => leg.isInternational), [false, false, true]);
  // Five days in Phoenix is a duty station, not a layover
  assert.deepEqual(legs.map((leg) => leg.reason), ['LAYOVER', 'TDY_STATION', 'TDY_STATION']);
  assert.equal(legs[0].transport.type, 'govt-ticket-flight');
});

test('receipts flag duplicates, other currencies and anything uncertain', () => {
  const first = toReceiptItem(taxi, 'r1', 'taxi.pdf', [], []);
  assert.deepEqual(
    [first.amount, first.currency, first.confidence, first.duplicateOf],
    [42, undefined, 1, null]
  );
  assert.equal(toReceiptItem(taxi, 'r2', 'again.pdf', [first], []).duplicateOf, 'taxi.pdf');
  assert.equal(toReceiptItem({ ...taxi, total: 43 }, 'r3', 'b.pdf', [first], []).duplicateOf, null);
  assert.equal(toReceiptItem({ ...taxi, currency: 'EUR' }, 'r4', 'c.pdf', [], []).currency, 'EUR');
  // Card charges are repaid to the card, not to the mariner
  assert.equal(first.paidWithGTCC, false);
  assert.equal(toReceiptItem({ ...taxi, paidWithGTCC: true }, 'r6', 'e.pdf', [], []).paidWithGTCC, true);
  for (const unsure of [{ total: null }, { date: null }, { isHardToRead: true }]) {
    assert.ok(toReceiptItem({ ...taxi, ...unsure }, 'r5', 'd.pdf', [], []).confidence < 0.75);
  }
});

test("orders fill in the claim but don't replace the mariner's name", () => {
  const form = {
    authorizationNumber: '',
    purpose: '',
    travelType: 'CONUS',
    traveler: { firstName: 'Jo', middleInitial: '', lastName: '', grade: 7 },
  } as TravelClaimForm;
  const orders: DocumentFields<'orders'> = {
    orderNumber: 'TEST01',
    firstName: 'Jordan',
    middleInitial: 'Q',
    lastName: 'Sample',
    grade: null,
    purpose: 'Going to Training',
    travelType: null,
    from: null,
    to: null,
  };
  const { traveler, ...claim } = applyOrders(form, orders);
  assert.deepEqual(claim, {
    authorizationNumber: 'TEST01',
    purpose: 'Going to Training',
    travelType: 'CONUS',
  });
  assert.deepEqual(traveler, { firstName: 'Jo', middleInitial: 'Q', lastName: 'Sample', grade: 7 });
});

test('blank answers and impossible dates are refused', () => {
  assert.equal(hasUsefulFields({ ...taxi, vendor: null, total: null }), false);
  assert.equal(hasUsefulFields({ flights: [], payment: null, isGovernmentPaid: false }), false);
  assert.equal(hasUsefulFields(taxi), true);
  for (const date of ['2026-13-01', '1115-11-26']) {
    assert.equal(DOCUMENT_SCHEMAS.receipt.safeParse({ ...taxi, date }).success, false);
  }
});
