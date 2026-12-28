/**
 * Works out which costs go on the travel claim.
 * The Expenses step, the Review step and the DD 1351-2 all use these, so they always match.
 */

import { AdditionalExpense, ReceiptItem, TravelClaimForm, TRANSPORT_OPTIONS } from './types';

/** Fares, tickets and bag fees entered on the itinerary, as expense lines. */
export function getItineraryExpenses(formData: TravelClaimForm): AdditionalExpense[] {
  return formData.itinerary.flatMap((leg) => {
    const { transport } = leg;
    const expenses: AdditionalExpense[] = [];

    // A cost stays saved after its field is hidden (say, a taxi changed to a duty
    // driver), so only count costs the mariner can still see and correct.
    const fareName = TRANSPORT_OPTIONS.find((o) => o.value === transport.type)?.expenseName;
    if (fareName && transport.cost) {
      expenses.push({
        id: `${leg.id}-fare`,
        date: leg.departureDate,
        description: fareName,
        amount: transport.cost,
        paidWithGTCC: transport.paidWithGTCC ?? false,
      });
    }
    if (leg.isFlight && transport.hasCheckedBags && transport.baggageCost) {
      expenses.push({
        id: `${leg.id}-baggage`,
        date: leg.departureDate,
        description: 'Baggage fee',
        amount: transport.baggageCost,
        paidWithGTCC: transport.baggagePaidWithGTCC ?? false,
      });
    }

    return expenses;
  });
}

/** Every expense on the claim, whether paid out of pocket or with the travel card. */
export function getClaimExpenses(formData: TravelClaimForm): AdditionalExpense[] {
  return [...getItineraryExpenses(formData), ...formData.additionalExpenses];
}

/** Total charged to the government travel card, for the split disbursement. */
export function calculateGtccTotal(formData: TravelClaimForm): number {
  const expenses = getClaimExpenses(formData)
    .filter((expense) => expense.paidWithGTCC)
    .reduce((sum, expense) => sum + expense.amount, 0);
  // Delay hotels go in the lodging column of the voucher, so they are not expense lines.
  const hotels = formData.itinerary
    .filter((leg) => leg.hadExtendedDelay && leg.delayHotelPaidWithGTCC)
    .reduce((sum, leg) => sum + (leg.delayHotelCost ?? 0), 0);
  return expenses + hotels;
}

// The id ties an expense to its receipt, so a receipt can only be added once.
export const receiptExpenseId = (receiptId: string) => `exp-${receiptId}`;

export const isReceiptOnClaim = (formData: TravelClaimForm, receipt: ReceiptItem) =>
  formData.additionalExpenses.some((exp) => exp.id === receiptExpenseId(receipt.id));
