/** Step 6: check everything, then download or save */

import { useContext } from 'react';
import SaveToAccount from '@/components/tools/SaveToAccount';
import { ClaimDocuments } from '../ClaimDocuments';
import { ClaimDocument } from '../claim-documents';
import { FormFillError, generateTravelClaimPackage } from '../pdf-generator';
import type { useClaimUploads } from '../use-claim-uploads';
import { Plane, MapPin, Clock, FileText, User, DollarSign, Edit3, ArrowRight } from 'lucide-react';
import { parseISO } from 'date-fns';
import { TravelClaimForm, TRANSPORT_OPTIONS, STOP_REASON_OPTIONS, getLocationLabel } from '../types';
import { calculateAllCompTime, formatHoursDisplay } from '../comp-time-utils';
import { calculateGtccTotal, getClaimExpenses, isReceiptOnClaim } from '../expense-utils';
import {
  SectionCard,
  InfoBox,
  getLocationIcon,
  ExpenseRows,
  FieldNotices,
  UncountedLegsWarning,
} from '../wizard-ui';

/** Supabase's free plan refuses bigger files */
const MAX_SAVED_PDF_BYTES = 50 * 1024 * 1024;

export function ReviewStep({
  formData,
  documents,
  uploads,
  onEditLeg,
  onDownload,
  isGenerating,
  error,
  onFinalize,
}: {
  formData: TravelClaimForm;
  documents: ClaimDocument[];
  uploads: ReturnType<typeof useClaimUploads>;
  onEditLeg: (legId: string) => void;
  onDownload: () => void;
  isGenerating: boolean;
  error: string | null;
  /** Records the claim as final once its PDF is stored */
  onFinalize: (userId: string, pdfPath: string) => Promise<void>;
}) {
  const notices = useContext(FieldNotices);
  const { totals } =
    formData.itinerary.length > 0
      ? calculateAllCompTime(formData.itinerary, formData.traveler)
      : { totals: { compTimeRequested: 0 } };
  const gtccTotal = calculateGtccTotal(formData);
  const claimExpenses = getClaimExpenses(formData);
  const unclaimedReceipts = (formData.receipts ?? []).filter(
    (receipt) => !isReceiptOnClaim(formData, receipt)
  ).length;

  // A final claim can't be corrected, so stop the gaps that would make it useless
  const { firstName, lastName, dodId } = formData.traveler;
  const missing = [
    !(firstName && lastName) && 'your full name',
    !dodId && 'your DoD ID',
    formData.itinerary.length === 0 && 'at least one itinerary leg',
    totals.compTimeRequested > 0 &&
      !formData.travelOrdersIssued &&
      !formData.transportationExplanation?.trim() &&
      'the transportation that was authorized (Trip Info step)',
  ].filter(Boolean);

  // They can finalize without these, but can't add them afterward
  const missingDocuments = documents
    .filter(({ file }) => !file)
    .map(({ label, uploadedName }) => uploadedName ?? `your ${label.toLowerCase()}`);

  const makeSavedPdf = async () => {
    const pdf = await generateTravelClaimPackage(
      formData,
      documents.flatMap(({ file }) => file ?? [])
    );
    if (pdf.length > MAX_SAVED_PDF_BYTES) {
      throw new FormFillError(
        'Your PDF is over 50 MB, so it can\'t be saved to your account. Use smaller documents, or download the PDF instead.'
      );
    }
    return pdf;
  };

  return (
    <div className="space-y-6">
      {notices.length > 0 && (
        <InfoBox type="warning">
          <p>These entries look unusual. Check them before you submit your claim.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {notices.map(({ id, step, label, text }) => (
              <li key={id}>
                <span className="font-medium">{label}</span> ({step} step): {text}
              </li>
            ))}
          </ul>
        </InfoBox>
      )}

      {/* Traveler Summary */}
      <SectionCard
        title="Traveler Information"
        icon={<User className="w-5 h-5 text-violet-600" />}
      >
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Name</p>
            <p className="font-medium">
              {formData.traveler.firstName} {formData.traveler.middleInitial}{' '}
              {formData.traveler.lastName}
            </p>
          </div>
          <div>
            <p className="text-gray-500">Position</p>
            <p className="font-medium">{formData.traveler.position}</p>
          </div>
          <div>
            <p className="text-gray-500">Grade</p>
            <p className="font-medium">GS-{formData.traveler.grade}</p>
          </div>
          <div>
            <p className="text-gray-500">DoD ID</p>
            <p className="font-medium">{formData.traveler.dodId}</p>
          </div>
          <div>
            <p className="text-gray-500">Email</p>
            <p className="font-medium break-words">{formData.traveler.email}</p>
          </div>
          <div>
            <p className="text-gray-500">Phone</p>
            <p className="font-medium">
              {formData.traveler.phone || 'Not provided'}
            </p>
          </div>
        </div>
      </SectionCard>

      {/* Trip Summary */}
      <SectionCard
        title="Trip Details"
        icon={<Plane className="w-5 h-5 text-violet-600" />}
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Purpose</p>
            <p className="font-medium">
              {formData.purpose === 'Other'
                ? formData.customPurpose
                : formData.purpose}
            </p>
          </div>
          <div>
            <p className="text-gray-500">Authorization #</p>
            <p className="font-medium">
              {formData.authorizationNumber || 'N/A'}
            </p>
          </div>
          <div>
            <p className="text-gray-500">Travel Type</p>
            <p className="font-medium">{formData.travelType}</p>
          </div>
          <div>
            <p className="text-gray-500">GTCC Split</p>
            <p className="font-medium">${gtccTotal.toFixed(2)}</p>
          </div>
        </div>
      </SectionCard>

      {/* Itinerary Summary with Edit Buttons */}
      <SectionCard
        title="Itinerary"
        icon={<MapPin className="w-5 h-5 text-violet-600" />}
      >
        {formData.itinerary.length === 0 ? (
          <p className="text-gray-500 text-center py-4">No legs added.</p>
        ) : (
          <div className="space-y-3">
            {formData.itinerary.map((leg, index) => (
              <div
                key={leg.id}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-4 bg-gray-50 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 shrink-0 rounded-full bg-violet-100 text-violet-600 flex items-center justify-center font-semibold text-sm">
                    {index + 1}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-medium text-gray-900">
                      {getLocationIcon(leg.from.type)}
                      <span>
                        {leg.from.details || getLocationLabel(leg.from.type)}
                      </span>
                      <ArrowRight className="w-4 h-4 text-gray-400" />
                      {getLocationIcon(leg.to.type)}
                      <span>
                        {leg.to.details || getLocationLabel(leg.to.type)}
                      </span>
                    </div>
                    <div className="text-sm text-gray-500 mt-1">
                      {leg.departureDate && leg.departureTime && (
                        <>
                          {parseISO(leg.departureDate).toLocaleDateString()}{' '}
                          {leg.departureTime}
                          {' → '}
                        </>
                      )}
                      {leg.arrivalDate && leg.arrivalTime && (
                        <>
                          {parseISO(leg.arrivalDate).toLocaleDateString()}{' '}
                          {leg.arrivalTime}
                        </>
                      )}
                      <span className="mx-2">•</span>
                      {
                        TRANSPORT_OPTIONS.find(
                          (o) => o.value === leg.transport.type
                        )?.label
                      }
                      <span className="mx-2">•</span>
                      {
                        STOP_REASON_OPTIONS.find(
                          (o) => o.value === leg.reason
                        )?.label
                      }
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => onEditLeg(leg.id)}
                  className="ml-auto flex items-center gap-1 px-3 py-1.5 text-violet-600 hover:bg-violet-100 rounded-lg transition-colors text-sm"
                >
                  <Edit3 className="w-4 h-4" />
                  Edit
                </button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Expenses Summary */}
      <SectionCard
        title="Expenses"
        icon={<DollarSign className="w-5 h-5 text-violet-600" />}
      >
        {claimExpenses.length === 0 ? (
          <p className="text-gray-500 text-center py-4">No expenses added.</p>
        ) : (
          <ExpenseRows expenses={claimExpenses} />
        )}
        {unclaimedReceipts > 0 && (
          <div className="mt-4">
            <InfoBox type="warning">
              {unclaimedReceipts === 1
                ? '1 uploaded receipt is not on this claim.'
                : `${unclaimedReceipts} uploaded receipts are not on this claim.`}{' '}
              To claim a cost that isn&apos;t listed above, go back to the Expenses step and add it.
            </InfoBox>
          </div>
        )}
      </SectionCard>

      {/* Comp Time Summary */}
      <SectionCard
        title="Comp Time Summary"
        icon={<Clock className="w-5 h-5 text-violet-600" />}
      >
        <UncountedLegsWarning itinerary={formData.itinerary} />
        <div className="flex items-center justify-between">
          <p className="text-gray-600">Total Comp Time to be Requested:</p>
          <p className="text-3xl font-bold text-violet-600">
            {formatHoursDisplay(totals.compTimeRequested)}
          </p>
        </div>
      </SectionCard>

      <ClaimDocuments documents={documents} uploads={uploads} />

      {/* Action Buttons */}
      <div className="flex flex-col items-center gap-4 pt-4">
        {error && <InfoBox type="warning">{error}</InfoBox>}

        <div className="flex flex-wrap justify-center gap-3">
          <button
            onClick={onDownload}
            disabled={isGenerating}
            className="px-8 py-4 bg-gradient-to-r from-violet-600 to-purple-600 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl hover:from-violet-700 hover:to-purple-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-3"
          >
            {isGenerating ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Making your PDF...
              </>
            ) : (
              <>
                <FileText className="w-5 h-5" />
                Download PDF
              </>
            )}
          </button>
          <SaveToAccount
            storageFolder="travel_claim"
            formLabel="Travel Claim"
            generatePdf={makeSavedPdf}
            getErrorMessage={(e) => (e instanceof FormFillError ? e.message : undefined)}
            buttonText="Finalize and Save to My Account"
            disabled={missing.length > 0}
            confirmMessage={`${
              missingDocuments.length > 0
                ? `Your PDF doesn't have ${new Intl.ListFormat('en', { type: 'disjunction' }).format(missingDocuments)}. `
                : ''
            }Finalize this claim? You won't be able to change it afterward.`}
            onUploaded={onFinalize}
          />
        </div>

        <InfoBox type={missing.length > 0 ? 'warning' : 'info'}>
          {missing.length > 0
            ? `Before you can finalize, add ${missing.join(' and ')}.`
            : "Finalizing saves a read-only copy of this PDF to your account, with your documents in it. You can't change it afterward, but you can copy it into a new draft."}
        </InfoBox>

        <p className="text-sm text-gray-500 text-center">
          {totals.compTimeRequested > 0
            ? 'Your PDF has both forms, then your documents.'
            : "Your PDF has the DD 1351-2, then your documents. There is no comp time to request, so you don't need the comp time form."}
          <br />
          Submit it to MSC Travel (N842) with all required receipts.
        </p>
      </div>
    </div>
  );
}
