/**
 * Checks that a claim draft survives a reload. Run with: npm test
 */

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  continuesAccountDraft,
  createDraft,
  deleteBrowserDraft,
  loadBrowserDraft,
  saveBrowserDraft,
  type ClaimDraft,
} from './claim-draft';
import type { AdditionalExpense, ItineraryLeg, ReceiptItem, TransportDetails } from './types';

let stored = new Map<string, string>();

function useStorage(storage: Partial<Storage>) {
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
}

beforeEach(() => {
  stored = new Map();
  useStorage({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => void stored.set(key, value),
    removeItem: (key) => void stored.delete(key),
  });
});

const place = { type: 'Airport', details: 'BALTIMORE, MD', city: 'BALTIMORE', state: 'MD' } as const;

// Required<> makes the type check fail here when a field is added to the form, as a reminder
// to add it to the draft too.
const transport: Required<TransportDetails> = {
  type: 'taxi-uber',
  cost: 42.5,
  paidWithGTCC: true,
  miles: 12,
  baggageCost: 35,
  baggagePaidWithGTCC: false,
  hasCheckedBags: true,
};
const leg: Required<ItineraryLeg> = {
  id: 'leg-1',
  from: place,
  to: place,
  departureDate: '2026-11-15',
  departureTime: '08:00',
  arrivalDate: '2026-11-15',
  arrivalTime: '10:30',
  departureTimezone: 'America/New_York',
  arrivalTimezone: '',
  transport,
  reason: 'LAYOVER',
  hadExtendedDelay: true,
  delayHotelCost: 120,
  delayHotelPaidWithGTCC: true,
  isFlight: true,
  isInternational: false,
  flightInfo: 'Sample Air 1421',
};
const expense: Required<AdditionalExpense> = {
  id: 'exp-1',
  date: '2026-11-15',
  description: 'Taxi',
  amount: 42,
  paidWithGTCC: false,
};
const receipt: Required<ReceiptItem> = {
  id: 'receipt-1',
  fileName: 'taxi.png',
  vendor: 'Sample Cab',
  amount: 42,
  currency: 'USD',
  date: '2026-11-15',
  dateRange: { start: '2026-11-15', end: '2026-11-16' },
  category: 'ground_transport',
  paidWithGTCC: true,
  location: 'Baltimore',
  confidence: 0.9,
  linkedLegId: null,
  duplicateOf: null,
  notes: ['Check the amount'],
};
const draft: Omit<ClaimDraft, 'savedAt'> = {
  currentStep: 'expenses',
  completedSteps: ['intake', 'overview'],
  intakeMode: 'ocr',
  formData: {
    traveler: {
      firstName: 'Jordan',
      middleInitial: 'A',
      lastName: 'Sample',
      grade: 9,
      position: 'Chief Engineer',
      dodId: '',
      email: 'jordan@example.com',
      phone: '555-010-0000',
      street: '1 Test St',
      city: 'Baltimore',
      state: 'MD',
      zip: '21201',
      isMasterOrChiefEngineer: true,
      workSchedule: '0800-1630',
    },
    tripStart: place,
    tripEnd: place,
    authorizationNumber: 'TEST01',
    travelOrdersIssued: false,
    transportationExplanation: 'Rode contract bus from Norfolk to Freehold',
    purpose: 'Other',
    customPurpose: 'Sample purpose',
    travelType: 'OCONUS',
    receivedAdvance: true,
    advanceAmount: 100,
    itinerary: [leg],
    additionalExpenses: [expense],
    receipts: [receipt],
    ordersFileName: 'orders.pdf',
    itineraryFileName: 'itinerary.pdf',
  },
};

const saveDraft = (answers: typeof draft, accountVersions: string[] = []) =>
  saveBrowserDraft(createDraft(answers), accountVersions);

test('a draft comes back exactly as it was saved', () => {
  assert.equal(saveDraft(draft), true);
  const { savedAt, accountVersions, ...loaded } = loadBrowserDraft()!;
  assert.deepEqual(accountVersions, []);
  assert.deepEqual(loaded, draft);
  assert.ok(Date.now() - Date.parse(savedAt) < 5000);
});

test('the DoD ID is never written to the browser', () => {
  const { formData } = draft;
  saveDraft({
    ...draft,
    formData: { ...formData, traveler: { ...formData.traveler, dodId: '1234567890' } },
  });
  assert.ok(![...stored.values()].join().includes('1234567890'));
});

test('a draft with dropdowns left on "Select..." still loads', () => {
  const blankLeg = {
    ...leg,
    from: { ...place, type: '' },
    transport: { ...transport, type: '' },
    reason: '',
  } as unknown as ItineraryLeg;
  const { formData } = draft;
  const traveler = { ...formData.traveler, grade: NaN };
  saveDraft({ ...draft, formData: { ...formData, traveler, itinerary: [blankLeg] } });
  assert.deepEqual(loadBrowserDraft()!.formData, { ...formData, traveler, itinerary: [blankLeg] });
});

test('a damaged draft is reported instead of opened', () => {
  for (const damaged of ['not json', '{}', 'WRONG']) {
    saveDraft(draft);
    const [key, value] = [...stored][0];
    stored.set(key, damaged === 'WRONG' ? value.replace('"LAYOVER"', '"NOT_A_REASON"') : damaged);
    assert.throws(loadBrowserDraft);
  }
});

test('a deleted draft is gone', () => {
  saveDraft(draft);
  deleteBrowserDraft();
  assert.equal(stored.size, 0);
  assert.equal(loadBrowserDraft(), null);
});

test('blocked or full storage does not break the page', () => {
  const refuse = () => {
    throw new Error('Storage refused');
  };
  useStorage({ getItem: refuse, setItem: refuse, removeItem: refuse });
  assert.equal(saveDraft(draft), false);
  assert.equal(loadBrowserDraft(), null);
  assert.doesNotThrow(deleteBrowserDraft);
});

test('unsent changes continue the account draft, and a draft from another device does not', () => {
  saveDraft(draft, ['2026-12-28T10:00:00.000Z', '2026-12-28T10:05:00.000Z']);
  const browser = loadBrowserDraft()!;
  const account = createDraft(draft);
  const savedByThisBrowser = ['2026-12-28T10:00:00.000Z', '2026-12-28T10:05:00.000Z', browser.savedAt];
  for (const savedAt of savedByThisBrowser) {
    assert.equal(continuesAccountDraft(browser, { ...account, savedAt }), true);
  }
  assert.equal(
    continuesAccountDraft(browser, { ...account, savedAt: '2026-12-28T10:07:00.000Z' }),
    false
  );
});
