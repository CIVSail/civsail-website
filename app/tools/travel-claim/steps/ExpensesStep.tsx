/** Step 4: other costs and receipts */

import { Plane, FileText, Plus, Trash2, Check, DollarSign } from 'lucide-react';
import { parseISO } from 'date-fns';
import { AdditionalExpense, ReceiptItem, ReceiptCategory, getLocationLabel } from '../types';
import {
  calculateGtccTotal,
  getClaimExpenses,
  getItineraryExpenses,
  isReceiptOnClaim,
  receiptExpenseId,
} from '../expense-utils';
import {
  SectionCard,
  Select,
  Input,
  InfoBox,
  DropZone,
  UploadNotice,
  ExpenseRows,
  RemoveReceiptButton,
  ClaimStepProps,
} from '../wizard-ui';
import { SignInToUpload } from '../SignInToUpload';

const formatReceiptCategory = (category?: ReceiptCategory) => {
  if (!category) return 'Uncategorized';
  return category
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
};

const formatReceiptDateRange = (range?: { start: string; end: string }) => {
  if (!range) return null;
  const start = parseISO(range.start);
  const end = parseISO(range.end);
  if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf())) {
    return `${range.start}–${range.end}`;
  }
  const startLabel = start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  const endLabel = end.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  return `${startLabel}–${endLabel}`;
};

export function ExpensesStep({
  formData,
  setFormData,
  isSignedIn,
  onReceiptFiles,
  isReadingReceipts,
  receiptError,
}: ClaimStepProps & {
  isSignedIn: boolean;
  onReceiptFiles: (files: File[]) => void;
  isReadingReceipts: boolean;
  receiptError: string | null;
}) {
  const addExpense = () => {
    const newExpense: AdditionalExpense = {
      id: `exp-${Date.now()}`,
      date: '',
      description: '',
      amount: 0,
      paidWithGTCC: false,
    };

    setFormData({
      ...formData,
      additionalExpenses: [...formData.additionalExpenses, newExpense],
    });
  };

  const updateExpense = (
    expId: string,
    updates: Partial<AdditionalExpense>
  ) => {
    setFormData({
      ...formData,
      additionalExpenses: formData.additionalExpenses.map((exp) =>
        exp.id === expId ? { ...exp, ...updates } : exp
      ),
    });
  };

  const deleteExpense = (expId: string) => {
    setFormData({
      ...formData,
      additionalExpenses: formData.additionalExpenses.filter(
        (exp) => exp.id !== expId
      ),
    });
  };

  const assignReceiptToLeg = (receiptId: string, legId: string | null) => {
    setFormData((prev) => ({
      ...prev,
      receipts: (prev.receipts ?? []).map((receipt) =>
        receipt.id === receiptId ? { ...receipt, linkedLegId: legId } : receipt
      ),
    }));
  };

  const addReceiptExpense = (receipt: ReceiptItem) => {
    setFormData((prev) => ({
      ...prev,
      additionalExpenses: [
        ...prev.additionalExpenses,
        {
          id: receiptExpenseId(receipt.id),
          date: receipt.date ?? '',
          description: receipt.vendor ?? '',
          // The claim is in dollars, so an amount in another currency has to be converted first
          amount: receipt.currency ? 0 : receipt.amount ?? 0,
          paidWithGTCC: receipt.paidWithGTCC ?? false,
        },
      ],
    }));
  };

  const renderReceiptActions = (receipt: ReceiptItem) => {
    const onClaim = isReceiptOnClaim(formData, receipt);
    // A fare on the itinerary and its receipt are the same cost, so claiming both
    // would ask to be paid twice.
    const sameAmount =
      !onClaim &&
      getClaimExpenses(formData).some((expense) => expense.amount === receipt.amount);

    return (
      <div className="mt-2 w-full text-xs">
        <div className="flex items-center gap-3">
          {onClaim ? (
            <span className="inline-flex items-center gap-1 text-green-700">
              <Check className="w-3.5 h-3.5" />
              Added to expenses
            </span>
          ) : (
            <button
              type="button"
              onClick={() => addReceiptExpense(receipt)}
              className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to expenses
            </button>
          )}
          <RemoveReceiptButton receipt={receipt} formData={formData} setFormData={setFormData} />
        </div>
        {sameAmount && (
          <p className="mt-1 text-amber-700">
            Your claim already has an expense for ${receipt.amount?.toFixed(2)}. Check that this
            isn&apos;t the same one.
          </p>
        )}
      </div>
    );
  };

  const gtccTotal = calculateGtccTotal(formData);
  const itineraryExpenses = getItineraryExpenses(formData);
  // Deleting a leg or uploading a new itinerary leaves its receipts pointing at a
  // leg that is gone. Show them as unassigned so they don't disappear.
  const unassignedReceipts = (formData.receipts ?? []).filter(
    (receipt) => !formData.itinerary.some((leg) => leg.id === receipt.linkedLegId)
  );

  return (
    <div className="space-y-6">
      <InfoBox type="info">
        Add any additional reimbursable expenses not already captured in your
        itinerary (per diem is handled separately).
      </InfoBox>

      {/* GTCC Summary */}
      {gtccTotal > 0 && (
        <SectionCard
          title="GTCC Split Disbursement"
          icon={<DollarSign className="w-5 h-5 text-violet-600" />}
        >
          <div className="flex items-center justify-between">
            <p className="text-gray-600">
              Total GTCC charges to be reimbursed directly:
            </p>
            <p className="text-2xl font-bold text-violet-600">
              ${gtccTotal.toFixed(2)}
            </p>
          </div>
        </SectionCard>
      )}

      {itineraryExpenses.length > 0 && (
        <SectionCard
          title="From Your Itinerary"
          icon={<Plane className="w-5 h-5 text-violet-600" />}
        >
          <p className="text-sm text-gray-600 mb-2">
            These are already on your claim. To change one, edit its leg on the Itinerary step.
          </p>
          <ExpenseRows expenses={itineraryExpenses} />
        </SectionCard>
      )}

      {/* Additional Expenses */}
      <SectionCard
        title="Additional Expenses"
        icon={<DollarSign className="w-5 h-5 text-violet-600" />}
      >
        {formData.additionalExpenses.length === 0 ? (
          <p className="text-gray-500 text-center py-4">
            No additional expenses added yet.
          </p>
        ) : (
          <div className="space-y-4">
            {formData.additionalExpenses.map((expense, index) => (
              <div
                key={expense.id}
                role="group"
                aria-label={`Expense ${index + 1}`}
                className="p-4 bg-gray-50 rounded-lg"
              >
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label htmlFor={`exp-date-${expense.id}`} className="block text-sm font-medium text-gray-700 mb-1">
                      Date
                    </label>
                    <Input
                      id={`exp-date-${expense.id}`}
                      type="date"
                      value={expense.date}
                      onChange={(v) => updateExpense(expense.id, { date: v })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label htmlFor={`exp-desc-${expense.id}`} className="block text-sm font-medium text-gray-700 mb-1">
                      Description
                    </label>
                    <Input
                      id={`exp-desc-${expense.id}`}
                      value={expense.description}
                      onChange={(v) =>
                        updateExpense(expense.id, { description: v })
                      }
                      placeholder="Parking, tolls, etc."
                    />
                  </div>
                  <div>
                    <label htmlFor={`exp-amt-${expense.id}`} className="block text-sm font-medium text-gray-700 mb-1">
                      Amount ($)
                    </label>
                    <Input
                      id={`exp-amt-${expense.id}`}
                      type="number"
                      value={expense.amount || ''}
                      onChange={(v) =>
                        updateExpense(expense.id, {
                          amount: parseFloat(v) || 0,
                        })
                      }
                      placeholder="0.00"
                      step="0.01"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={expense.paidWithGTCC}
                      onChange={(e) =>
                        updateExpense(expense.id, {
                          paidWithGTCC: e.target.checked,
                        })
                      }
                      className="w-4 h-4 text-violet-600 rounded"
                    />
                    <span className="text-sm text-gray-600">
                      Paid with GTCC
                    </span>
                  </label>
                  <button
                    onClick={() => deleteExpense(expense.id)}
                    aria-label={`Delete expense ${index + 1}`}
                    className="text-red-600 hover:bg-red-50 p-2 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {expense.amount > 75 && (
                  <InfoBox type="warning">
                    Expenses over $75 require a receipt.
                  </InfoBox>
                )}
              </div>
            ))}
          </div>
        )}

        <button
          onClick={addExpense}
          className="mt-4 w-full py-3 border-2 border-dashed border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 hover:border-gray-400 transition-all flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </SectionCard>

      <SectionCard
        title="Receipts"
        icon={<FileText className="w-5 h-5 text-violet-600" />}
      >
        <UploadNotice />
        {isSignedIn ? (
          <DropZone
            accept="application/pdf,image/*"
            multiple
            onFiles={onReceiptFiles}
            className="border border-dashed border-gray-300 rounded-xl p-4"
          >
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-gray-600">
                Upload receipts or drop them here, then add the ones you are claiming to your expenses.
                Check the amount, and tick &quot;Paid with GTCC&quot; if you used your government travel card.
              </p>
              <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                Add receipts
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  multiple
                  className="sr-only"
                  // Lets a removed receipt be chosen again
                  onClick={(e) => {
                    e.currentTarget.value = '';
                  }}
                  onChange={(e) => onReceiptFiles(Array.from(e.target.files ?? []))}
                />
              </label>
            </div>
            {isReadingReceipts && <p className="mt-2 text-xs text-gray-500">Reading receipts...</p>}
            {receiptError && (
              <p role="alert" className="mt-2 text-xs text-red-600">
                {receiptError}
              </p>
            )}
          </DropZone>
        ) : (
          <SignInToUpload />
        )}

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-gray-100 rounded-xl p-4">
          <p className="text-sm font-semibold text-gray-900">Unassigned receipts</p>
          <div className="mt-3 space-y-3">
              {unassignedReceipts.map((receipt) => (
                  <div
                    key={receipt.id}
                    className={`rounded-lg border p-3 text-sm ${
                      receipt.confidence < 0.75
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-gray-900">
                          {receipt.vendor || receipt.fileName}
                        </p>
                        <p className="text-xs text-gray-500">
                          {receipt.date || 'Date unknown'}
                          {receipt.amount
                            ? ` • ${receipt.currency ? `${receipt.currency} ` : '$'}${receipt.amount.toFixed(2)}`
                            : ''}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">
                          {formatReceiptCategory(receipt.category)}
                          {receipt.dateRange
                            ? ` • ${formatReceiptDateRange(receipt.dateRange)}`
                            : ''}
                        </p>
                      </div>
                      <label htmlFor={`assign-${receipt.id}`} className="sr-only">
                        Assign {receipt.vendor || receipt.fileName} to a leg
                      </label>
                      <Select
                        id={`assign-${receipt.id}`}
                        value=""
                        onChange={(v) => assignReceiptToLeg(receipt.id, v || null)}
                        options={formData.itinerary.map((leg) => ({
                          value: leg.id,
                          label: `${leg.from.details || getLocationLabel(leg.from.type)} → ${
                            leg.to.details || getLocationLabel(leg.to.type)
                          }`,
                        }))}
                        placeholder="Assign"
                        className="max-w-[180px]"
                      />
                    </div>
                    {receipt.duplicateOf && (
                      <p className="mt-2 text-xs text-amber-700">
                        Possible duplicate of {receipt.duplicateOf}
                      </p>
                    )}
                    {receipt.currency && (
                      <p className="mt-2 text-xs text-amber-700">
                        This receipt is in {receipt.currency}. Enter the amount in U.S. dollars after adding it.
                      </p>
                    )}
                    {receipt.confidence < 0.75 && (
                      <p className="mt-2 text-xs text-amber-700">
                        AI wasn&apos;t sure — please confirm.
                      </p>
                    )}
                    {renderReceiptActions(receipt)}
                  </div>
                ))}
              {unassignedReceipts.length === 0 && (
                <p className="text-sm text-gray-500">No unassigned receipts.</p>
              )}
            </div>
          </div>

          <div className="border border-gray-100 rounded-xl p-4">
            <p className="text-sm font-semibold text-gray-900">Receipts by leg</p>
            <div className="mt-3 space-y-3">
              {formData.itinerary.map((leg) => {
                const linkedReceipts = (formData.receipts ?? []).filter(
                  (receipt) => receipt.linkedLegId === leg.id
                );
                return (
                  <div key={`receipt-leg-${leg.id}`} className="rounded-lg border border-gray-200 p-3">
                    <p className="text-sm font-medium text-gray-900">
                      {leg.from.details || getLocationLabel(leg.from.type)} →{' '}
                      {leg.to.details || getLocationLabel(leg.to.type)}
                    </p>
                    <div className="mt-2 space-y-2">
                      {linkedReceipts.length === 0 ? (
                        <p className="text-xs text-gray-500">No receipts assigned.</p>
                      ) : (
                        linkedReceipts.map((receipt) => (
                          <div
                            key={receipt.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span>
                                {receipt.vendor || receipt.fileName}
                                {receipt.amount
                                  ? ` • ${receipt.currency ? `${receipt.currency} ` : '$'}${receipt.amount.toFixed(2)}`
                                  : ''}
                              </span>
                              <span className="text-xs text-gray-500">
                                {formatReceiptCategory(receipt.category)}
                                {receipt.dateRange
                                  ? ` • ${formatReceiptDateRange(receipt.dateRange)}`
                                  : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => assignReceiptToLeg(receipt.id, null)}
                              className="text-blue-600 hover:text-blue-700"
                            >
                              Unassign
                            </button>
                            {renderReceiptActions(receipt)}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
