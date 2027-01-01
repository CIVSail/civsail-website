import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFieldNotices } from './field-notices';
import { ItineraryLeg, TravelClaimForm, TravelerInfo } from './types';

const TODAY = new Date(2026, 11, 1);

const traveler: TravelerInfo = {
  firstName: 'Mary-Ann',
  middleInitial: 'A',
  lastName: "O'Sample Jr.",
  grade: 9,
  position: 'Able Seaman',
  dodId: '1234567890',
  email: 'jordan@example.com',
  phone: '(757) 555-0123',
  street: '12 Test Street',
  city: 'St. Petersburg',
  state: 'VA',
  zip: '23510',
  isMasterOrChiefEngineer: false,
  workSchedule: '0800-1630',
};

const leg = (changes: Partial<ItineraryLeg> = {}): ItineraryLeg => ({
  id: 'a',
  from: { type: 'Airport', details: 'Norfolk, VA' },
  to: { type: 'Airport', details: 'San Diego, CA' },
  departureDate: '2026-11-16',
  departureTime: '17:00',
  arrivalDate: '2026-11-16',
  arrivalTime: '20:00',
  departureTimezone: 'America/New_York',
  arrivalTimezone: 'America/Los_Angeles',
  transport: { type: 'govt-ticket-flight' },
  reason: 'TDY_STATION',
  isFlight: true,
  ...changes,
});

const claim = (changes: Partial<TravelClaimForm> = {}): TravelClaimForm => ({
  traveler,
  tripStart: { type: 'HOR', details: 'Norfolk, VA' },
  tripEnd: { type: 'Airport', details: 'San Diego, CA' },
  authorizationNumber: 'TEST01',
  travelOrdersIssued: true,
  purpose: 'Going to Training',
  travelType: 'CONUS',
  receivedAdvance: false,
  itinerary: [leg()],
  additionalExpenses: [
    { id: 'e', date: '2026-11-16', description: 'Parking', amount: 18.5, paidWithGTCC: false },
  ],
  ...changes,
});

const noticesFor = (changes: Partial<TravelClaimForm>) =>
  Object.fromEntries(getFieldNotices(claim(changes), TODAY).map(({ id, text }) => [id, text]));
const idsFor = (changes: Partial<TravelClaimForm>) => Object.keys(noticesFor(changes));
const idsForTraveler = (changes: Partial<TravelerInfo>) =>
  idsFor({ traveler: { ...traveler, ...changes } });

test('a normal claim and a blank one get no notices', () => {
  assert.deepEqual(noticesFor({}), {});
  const blank = Object.fromEntries(Object.keys(traveler).map((key) => [key, '']));
  assert.deepEqual(
    noticesFor({
      traveler: { ...traveler, ...blank, grade: 7, isMasterOrChiefEngineer: false },
      tripStart: { type: 'HOR', details: '' },
      authorizationNumber: '',
      itinerary: [leg({ departureDate: '', departureTime: '', arrivalDate: '', arrivalTime: '' })],
      additionalExpenses: [
        { id: 'e', date: '', description: '', amount: 0, paidWithGTCC: false },
      ],
    }),
    {}
  );
});

test('each traveler field is checked', () => {
  const wrong: Partial<TravelerInfo> = {
    firstName: 'J0rdan',
    middleInitial: '4',
    lastName: '???',
    dodId: '2',
    email: 'jordan@example',
    phone: '1',
    workSchedule: 'eight',
    street: '12',
    city: '12',
    state: 'ZZ',
    zip: '235',
  };
  assert.deepEqual(idsForTraveler(wrong).sort(), Object.keys(wrong).sort());
  assert.equal(
    noticesFor({ traveler: { ...traveler, dodId: '2' } }).dodId,
    'A DoD ID has 10 digits. This one has 1.'
  );
  assert.deepEqual(idsForTraveler({ dodId: '1111111111' }), ['dodId']);
});

test('phone numbers from the U.S. and other countries are accepted', () => {
  for (const phone of ['757-555-0123', '+1 757 555 0123', '7575550123 ext. 12', '+39 081 568 1234']) {
    assert.deepEqual(idsForTraveler({ phone }), [], phone);
  }
  for (const phone of ['555-0123', '0123456789', '5555555555', '+39 081', '390815681234']) {
    assert.deepEqual(idsForTraveler({ phone }), ['phone'], phone);
  }
});

test('an order number has 6 letters and numbers', () => {
  for (const authorizationNumber of ['A1B2C3', 'a1b2c3 ', '']) {
    assert.deepEqual(idsFor({ authorizationNumber }), [], authorizationNumber);
  }
  for (const authorizationNumber of ['A1B2C', 'A1B2C3D', 'N842-2024-12345', 'ORDERS']) {
    assert.deepEqual(idsFor({ authorizationNumber }), ['authNumber'], authorizationNumber);
  }
});

test('each leg is checked, with its time zones', () => {
  assert.deepEqual(idsFor({ itinerary: [leg({ arrivalTime: '13:00' })] }), ['arr-a-date']);
  assert.deepEqual(idsFor({ itinerary: [leg({ arrivalDate: '2026-11-26' })] }), ['arr-a-date']);
  // Crossing the date line lands the day before, which is right
  const dateLine = leg({
    departureTimezone: 'Pacific/Guam',
    departureTime: '07:00',
    arrivalTimezone: 'Pacific/Honolulu',
    arrivalDate: '2026-11-15',
    arrivalTime: '18:00',
  });
  assert.deepEqual(idsFor({ itinerary: [dateLine] }), []);
  assert.deepEqual(idsFor({ itinerary: [leg(), leg({ id: 'b' })] }), ['dep-b-date']);
  assert.deepEqual(
    idsFor({
      itinerary: [leg({ from: { type: 'Airport', details: '7' }, to: { type: 'Airport', details: '7' } })],
    }),
    ['from-details-a', 'to-details-a']
  );
  assert.deepEqual(
    idsFor({ itinerary: [leg({ to: { type: 'Airport', details: 'norfolk, va ' } })] }),
    ['to-details-a']
  );
});

test('dates in the future, over a year ago or outside the trip are noticed', () => {
  const textFor = (date: string) =>
    noticesFor({
      additionalExpenses: [
        { id: 'e', date, description: 'Parking', amount: 5, paidWithGTCC: false },
      ],
    })['exp-date-e'];
  assert.equal(textFor('2027-11-16'), 'This date is in the future.');
  assert.equal(textFor('12026-11-16'), 'This date is in the future.');
  assert.equal(textFor('0026-11-16'), 'This date is over a year ago. Check the year.');
  assert.equal(textFor('2026-11-20'), "This isn't during your trip.");
});

test('amounts are only checked in fields the mariner can see', () => {
  const costs = { cost: -5, baggageCost: 20_000, miles: -3 };
  const withCosts = (changes: Partial<ItineraryLeg>) =>
    idsFor({ itinerary: [leg({ delayHotelCost: -1, ...changes })], advanceAmount: -1 });
  assert.deepEqual(withCosts({ transport: { type: 'govt-ticket-flight', ...costs } }), []);
  assert.deepEqual(
    withCosts({
      transport: { type: 'commercial-flight-reimburse', hasCheckedBags: true, ...costs },
      hadExtendedDelay: true,
    }),
    ['transport-cost-a', 'baggage-cost-a', 'delay-hotel-a']
  );
  assert.deepEqual(idsFor({ receivedAdvance: true, advanceAmount: -1 }), ['advanceAmount']);
});
