/**
 * Notices for entries that look wrong.
 *
 * They never stop the mariner, because an unusual entry can still be right. Blank fields get none.
 */

import { addDays, format, subYears } from 'date-fns';
import { calculateTotalTravelTime, getArrival, getDeparture } from './comp-time-utils';
import { Location, TRANSPORT_OPTIONS, TravelClaimForm } from './types';

export interface FieldNotice {
  /** The id of the field it's about */
  id: string;
  step: 'Trip Info' | 'Itinerary' | 'Expenses';
  /** Names the field on the Review step */
  label: string;
  text: string;
}

/** States, DC, territories, Pacific nations with U.S. mail, and military mail */
const STATE_CODES =
  'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC AS GU MP PR VI FM MH PW AA AE AP'.split(
    ' '
  );

const MAX_USUAL_AMOUNT = 10_000;
const MAX_USUAL_MILES = 3_000;
const MAX_USUAL_LEG_DAYS = 3;

type Check = string | false | null | undefined;

const isOneDigitRepeated = (digits: string) => /^(\d)\1+$/.test(digits);
const hasWords = (text: string) => /\p{L}.*\p{L}/u.test(text);
const isName = (text: string) => /^[\p{L}\p{M}'’.,\-\s]+$/u.test(text) && /\p{L}/u.test(text);

function checkPhone(phone: string): Check {
  const number = phone.trim().replace(/\s*(x|ext\.?)\s*\d+$/i, '');
  const digits = number.replace(/\D/g, '');
  const isUsNumber = /^1?[2-9]\d{9}$/.test(digits);
  const isForeignNumber = number.startsWith('+') && /^[2-9]\d{7,14}$/.test(digits);
  if (!isUsNumber && !isForeignNumber) {
    return 'A U.S. phone number has 10 digits and starts with an area code. For another country, start with + and the country code.';
  }
  return isOneDigitRepeated(digits) && 'This is the same digit repeated.';
}

function checkDate(date: string, today: Date): Check {
  // Tomorrow is allowed, because it's already tomorrow on the other side of the date line.
  // A longer date has a year past 9999, which doesn't sort as text.
  if (date.length > 10 || date > format(addDays(today, 1), 'yyyy-MM-dd')) {
    return 'This date is in the future.';
  }
  return date < format(subYears(today, 1), 'yyyy-MM-dd') && 'This date is over a year ago. Check the year.';
}

function checkAmount(amount = 0): Check {
  if (amount < 0) return "An amount can't be negative.";
  return amount > MAX_USUAL_AMOUNT && 'This is over $10,000. Check the amount.';
}

const checkPlace = ({ details }: Location): Check =>
  !hasWords(details) && 'Enter the name of a place, such as Norfolk, VA.';

const isSamePlace = (a: Location, b: Location) =>
  a.type === b.type && a.details.trim().toLowerCase() === b.details.trim().toLowerCase();

export function getFieldNotices(formData: TravelClaimForm, today = new Date()): FieldNotice[] {
  const { traveler, itinerary } = formData;
  const notices: FieldNotice[] = [];

  const addTo =
    (step: FieldNotice['step']) =>
    (id: string, label: string, value: string | number | undefined, check: () => Check) => {
      const isBlank = !value || !String(value).trim();
      const text = !isBlank && check();
      if (text) notices.push({ id, step, label, text });
    };

  const trip = addTo('Trip Info');
  const NAME = 'Names usually only have letters.';
  trip('firstName', 'First name', traveler.firstName, () => !isName(traveler.firstName) && NAME);
  trip(
    'middleInitial',
    'Middle initial',
    traveler.middleInitial,
    () => !isName(traveler.middleInitial) && 'A middle initial is a letter.'
  );
  trip('lastName', 'Last name', traveler.lastName, () => !isName(traveler.lastName) && NAME);
  trip('dodId', 'DoD ID', traveler.dodId, () =>
    traveler.dodId.length !== 10
      ? `A DoD ID has 10 digits. This one has ${traveler.dodId.length}.`
      : isOneDigitRepeated(traveler.dodId) && 'This is the same digit repeated.'
  );
  trip(
    'email',
    'Email',
    traveler.email,
    () =>
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(traveler.email.trim()) &&
      'An email address looks like name@example.com.'
  );
  trip('phone', 'Phone', traveler.phone, () => checkPhone(traveler.phone));
  trip(
    'workSchedule',
    'Work schedule',
    traveler.workSchedule,
    () =>
      !/^([01]\d|2[0-3]):?[0-5]\d\s*[-–]\s*([01]\d|2[0-3]):?[0-5]\d$/.test(
        traveler.workSchedule.trim()
      ) && 'A work schedule usually looks like 0800-1630.'
  );
  trip(
    'street',
    'Street address',
    traveler.street,
    () =>
      !(hasWords(traveler.street) && /\d/.test(traveler.street)) &&
      'A street address usually has a number and a name.'
  );
  trip(
    'city',
    'City',
    traveler.city,
    () =>
      !(isName(traveler.city) && hasWords(traveler.city)) && 'City names usually only have letters.'
  );
  trip(
    'state',
    'State',
    traveler.state,
    () =>
      !STATE_CODES.includes(traveler.state) &&
      'Use a two-letter code, such as VA or GU. For military mail, use AA, AE or AP.'
  );
  trip(
    'zip',
    'ZIP',
    traveler.zip,
    () => traveler.zip.length !== 5 && `A ZIP Code has 5 digits. This one has ${traveler.zip.length}.`
  );
  trip(
    'authNumber',
    'Travel authorization number',
    formData.authorizationNumber,
    () =>
      !/^(?=.*\d)[a-z\d]{6}$/i.test(formData.authorizationNumber.trim()) &&
      'This usually has 6 letters and numbers, such as A1B2C3.'
  );
  // The fields below can be hidden, so only check the ones the mariner can see and correct
  const { customPurpose = '', transportationExplanation = '' } = formData;
  const WORDS = 'Describe this in words.';
  if (formData.purpose === 'Other') {
    trip('customPurpose', 'Purpose', customPurpose, () => !hasWords(customPurpose) && WORDS);
  }
  if (!formData.travelOrdersIssued) {
    trip(
      'transportationExplanation',
      'Authorized transportation',
      transportationExplanation,
      () => !hasWords(transportationExplanation) && WORDS
    );
  }
  if (formData.receivedAdvance) {
    trip('advanceAmount', 'Advance amount', formData.advanceAmount, () =>
      checkAmount(formData.advanceAmount)
    );
  }

  const route = addTo('Itinerary');
  route('trip-start', 'Trip start', formData.tripStart.details, () => checkPlace(formData.tripStart));
  route('trip-end', 'Trip end', formData.tripEnd.details, () => checkPlace(formData.tripEnd));
  itinerary.forEach((leg, index) => {
    const name = `Leg ${index + 1}`;
    const { transport } = leg;
    const mode = TRANSPORT_OPTIONS.find((option) => option.value === transport.type);
    const previous = itinerary[index - 1];

    route(`from-details-${leg.id}`, `${name} from`, leg.from.details, () => checkPlace(leg.from));
    route(
      `to-details-${leg.id}`,
      `${name} to`,
      leg.to.details,
      () => checkPlace(leg.to) || (isSamePlace(leg.from, leg.to) && 'This is where the leg starts.')
    );
    // Comparing times with a missing one is always false, so unfinished legs get no notice
    route(
      `dep-${leg.id}-date`,
      `${name} departure`,
      leg.departureDate,
      () =>
        (previous &&
          getDeparture(leg) < getArrival(previous) &&
          `This is before leg ${index} arrives. Check the dates, times and time zones.`) ||
        checkDate(leg.departureDate, today)
    );
    route(`arr-${leg.id}-date`, `${name} arrival`, leg.arrivalDate, () => {
      if (getArrival(leg) <= getDeparture(leg)) {
        return "This isn't after you depart. Check the dates, times and time zones.";
      }
      const days = calculateTotalTravelTime(leg) / 24;
      return days > MAX_USUAL_LEG_DAYS
        ? `This leg takes ${Math.round(days)} days. Check the dates.`
        : checkDate(leg.arrivalDate, today);
    });
    if (mode?.hasCost) {
      route(`transport-cost-${leg.id}`, `${name} cost`, transport.cost, () =>
        checkAmount(transport.cost)
      );
    }
    if (mode?.hasMiles) {
      const miles = transport.miles ?? 0;
      route(
        `transport-miles-${leg.id}`,
        `${name} miles`,
        miles,
        () => (miles < 0 || miles > MAX_USUAL_MILES) && 'Check the number of miles.'
      );
    }
    if (leg.isFlight && transport.hasCheckedBags) {
      route(`baggage-cost-${leg.id}`, `${name} baggage fee`, transport.baggageCost, () =>
        checkAmount(transport.baggageCost)
      );
    }
    if (leg.hadExtendedDelay) {
      route(`delay-hotel-${leg.id}`, `${name} hotel cost`, leg.delayHotelCost, () =>
        checkAmount(leg.delayHotelCost)
      );
    }
  });

  const cost = addTo('Expenses');
  const tripDates = itinerary
    .flatMap((leg) => [leg.departureDate, leg.arrivalDate])
    .filter(Boolean)
    .sort();
  formData.additionalExpenses.forEach((expense, index) => {
    const name = `Expense ${index + 1}`;
    const isOutsideTrip =
      tripDates.length > 0 &&
      (expense.date < tripDates[0] || expense.date > tripDates[tripDates.length - 1]);
    cost(
      `exp-date-${expense.id}`,
      `${name} date`,
      expense.date,
      () => checkDate(expense.date, today) || (isOutsideTrip && "This isn't during your trip.")
    );
    cost(
      `exp-desc-${expense.id}`,
      `${name} description`,
      expense.description,
      () => !hasWords(expense.description) && WORDS
    );
    cost(`exp-amt-${expense.id}`, `${name} amount`, expense.amount, () =>
      checkAmount(expense.amount)
    );
  });

  return notices;
}
