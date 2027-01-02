/** Step 1: upload documents or start by hand */

import React from 'react';
import { Edit3, UploadCloud } from 'lucide-react';
import { WizardStep } from '../types';
import {
  SectionCard,
  Input,
  DropZone,
  UploadNotice,
  RemoveButton,
  RemoveReceiptButton,
  ClaimStepProps,
} from '../wizard-ui';
import { SignInToUpload } from '../SignInToUpload';
import type { useClaimUploads } from '../use-claim-uploads';

function FileChip({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs bg-white border border-gray-200 rounded-full px-2 py-0.5 text-gray-600">
      {name}
      {children}
    </span>
  );
}

/** One upload area: choose or drop files, see how it went, and remove them (children) */
function UploadBox({
  title,
  hint,
  accept,
  multiple = false,
  onFiles,
  status,
  error,
  onRetry,
  children,
}: Omit<React.ComponentProps<typeof DropZone>, 'className'> & {
  title: string;
  hint: string;
  status: string;
  error: string | null;
  onRetry: () => void;
}) {
  const hasFiles = React.Children.toArray(children).length > 0;
  return (
    <DropZone
      accept={accept}
      multiple={multiple}
      onFiles={onFiles}
      className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-900">{title}</p>
          <p className="text-xs text-gray-500">{hint}. Choose or drop {multiple ? 'files' : 'a file'} here.</p>
        </div>
        <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
          Upload
          <input
            type="file"
            accept={accept}
            multiple={multiple}
            className="sr-only"
            // Lets a removed or failed file be chosen again
            onClick={(e) => {
              e.currentTarget.value = '';
            }}
            onChange={(e) => onFiles(Array.from(e.target.files ?? []))}
          />
        </label>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {hasFiles && <div className="mt-2 flex flex-wrap gap-2">{children}</div>}
      {/* A resumed draft has files but hasn't uploaded anything on this visit */}
      <p className="mt-2 text-xs text-gray-500">
        Status: {status === 'idle' && hasFiles ? 'ready' : status}
      </p>
      {status === 'error' && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 text-xs text-blue-600 hover:text-blue-700"
        >
          Retry or skip and enter manually
        </button>
      )}
    </DropZone>
  );
}

export function IntakeStep({
  formData,
  setFormData,
  intakeMode,
  setIntakeMode,
  goToStep,
  uploads,
  isSignedIn,
}: ClaimStepProps & {
  intakeMode: 'ocr' | 'manual' | null;
  setIntakeMode: (mode: 'ocr' | 'manual') => void;
  goToStep: (step: WizardStep) => void;
  uploads: ReturnType<typeof useClaimUploads>;
  isSignedIn: boolean;
}) {
  const {
    uploadStatus,
    uploadErrors,
    updateUploadStatus,
    handleOrdersUpload,
    handleItineraryUpload,
    handleReceiptFilesUpload,
    removeOrders,
    removeItinerary,
  } = uploads;

  return (
    <div className="space-y-6">
      <SectionCard
        title="Start your travel claim"
        icon={<UploadCloud className="w-5 h-5 text-blue-600" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            onClick={() => setIntakeMode('ocr')}
            className={`text-left border rounded-2xl p-5 transition-colors hover:border-blue-300 hover:bg-blue-50/40 ${
              intakeMode === 'ocr'
                ? 'border-blue-400 bg-blue-50/60'
                : 'border-gray-200 bg-white'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">Upload documents (faster)</p>
                <p className="text-sm text-gray-600 mt-1">
                  Orders, itinerary, and receipts pre-fill the trip skeleton.
                </p>
              </div>
            </div>
          </button>

          <button
            onClick={() => {
              setIntakeMode('manual');
              goToStep('overview');
            }}
            className={`text-left border rounded-2xl p-5 transition-colors hover:border-blue-300 hover:bg-blue-50/40 ${
              intakeMode === 'manual'
                ? 'border-blue-400 bg-blue-50/60'
                : 'border-gray-200 bg-white'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <p className="font-semibold text-gray-900">Enter manually</p>
                <p className="text-sm text-gray-600 mt-1">
                  Best if you already know all details.
                </p>
              </div>
            </div>
          </button>
        </div>

        {intakeMode === 'ocr' && (
          <div className="mt-6 space-y-5">
            <div className="border border-gray-200 rounded-xl p-5 bg-white">
              <h4 className="text-sm font-semibold text-gray-900">Confirm trip endpoints</h4>
              <p className="text-xs text-gray-500 mt-1">
                These two points anchor the trip skeleton. You can edit them later.
              </p>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="trip-start" className="block text-sm font-medium text-gray-700 mb-1">
                    Where did this trip start?
                  </label>
                  <Input
                    id="trip-start"
                    value={formData.tripStart.details}
                    onChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        tripStart: { ...prev.tripStart, details: v },
                      }))
                    }
                    placeholder="Home, ship, or port"
                  />
                </div>
                <div>
                  <label htmlFor="trip-end" className="block text-sm font-medium text-gray-700 mb-1">
                    Where did this trip end?
                  </label>
                  <Input
                    id="trip-end"
                    value={formData.tripEnd.details}
                    onChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        tripEnd: { ...prev.tripEnd, details: v },
                      }))
                    }
                    placeholder="Final destination"
                  />
                </div>
              </div>
            </div>
            <UploadNotice />
            {isSignedIn ? (
              <div className="grid grid-cols-1 gap-4">
                <UploadBox
                  title="Orders (required)"
                  hint="PDF, JPG, PNG"
                  accept="application/pdf,image/*"
                  onFiles={handleOrdersUpload}
                  status={uploadStatus.orders}
                  error={uploadErrors.orders}
                  onRetry={() => updateUploadStatus('orders', 'idle', null)}
                >
                  {formData.ordersFileName && (
                    <FileChip name={formData.ordersFileName}>
                      <RemoveButton label={`Remove ${formData.ordersFileName}`} onClick={removeOrders} />
                    </FileChip>
                  )}
                </UploadBox>
                <UploadBox
                  title="E-Ticket / Itinerary (required)"
                  hint="PDF, JPG, PNG"
                  accept="application/pdf,image/*"
                  onFiles={handleItineraryUpload}
                  status={uploadStatus.itinerary}
                  error={uploadErrors.itinerary}
                  onRetry={() => updateUploadStatus('itinerary', 'idle', null)}
                >
                  {formData.itineraryFileName && (
                    <FileChip name={formData.itineraryFileName}>
                      <RemoveButton
                        label={`Remove ${formData.itineraryFileName} and its legs`}
                        onClick={removeItinerary}
                      />
                    </FileChip>
                  )}
                </UploadBox>
                <UploadBox
                  title="Receipts (optional)"
                  hint="PDF, JPG, PNG, HEIC"
                  accept="application/pdf,image/*"
                  multiple
                  onFiles={handleReceiptFilesUpload}
                  status={uploadStatus.receipts}
                  error={uploadErrors.receipts}
                  onRetry={() => updateUploadStatus('receipts', 'idle', null)}
                >
                  {formData.receipts?.map((receipt) => (
                    <FileChip key={receipt.id} name={receipt.fileName}>
                      <RemoveReceiptButton receipt={receipt} formData={formData} setFormData={setFormData} />
                    </FileChip>
                  ))}
                </UploadBox>
              </div>
            ) : (
              <SignInToUpload />
            )}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
