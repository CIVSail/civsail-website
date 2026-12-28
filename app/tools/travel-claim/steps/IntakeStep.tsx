/** Step 1: upload documents or start by hand */

import { Edit3, UploadCloud } from 'lucide-react';
import { WizardStep } from '../types';
import { SectionCard, Input, RemoveReceiptButton, ClaimStepProps } from '../wizard-ui';
import type { useClaimUploads } from '../use-claim-uploads';

export function IntakeStep({
  formData,
  setFormData,
  intakeMode,
  setIntakeMode,
  goToStep,
  uploads,
}: ClaimStepProps & {
  intakeMode: 'ocr' | 'manual' | null;
  setIntakeMode: (mode: 'ocr' | 'manual') => void;
  goToStep: (step: WizardStep) => void;
  uploads: ReturnType<typeof useClaimUploads>;
}) {
  const {
    uploadStatus,
    uploadErrors,
    uploadFiles,
    updateUploadStatus,
    handleOrdersUpload,
    handleItineraryUpload,
    handleReceiptFilesUpload,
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
                  <label className="block text-sm font-medium text-gray-700 mb-1">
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
                  <label className="block text-sm font-medium text-gray-700 mb-1">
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
            <div className="grid grid-cols-1 gap-4">
              <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">Orders (required)</p>
                    <p className="text-xs text-gray-500">PDF only</p>
                  </div>
                  <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                    Upload
                    <input
                      type="file"
                      accept="application/pdf"
                      className="sr-only"
                      onChange={(e) => handleOrdersUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                {uploadErrors.orders && (
                  <p className="mt-2 text-xs text-red-600">{uploadErrors.orders}</p>
                )}
                {uploadFiles.orders && (
                  <p className="mt-2 text-xs text-gray-600">Uploaded: {uploadFiles.orders}</p>
                )}
                <p className="mt-2 text-xs text-gray-500">Status: {uploadStatus.orders}</p>
                {uploadStatus.orders === 'error' && (
                  <button
                    type="button"
                    onClick={() => updateUploadStatus('orders', 'idle', null)}
                    className="mt-2 text-xs text-blue-600 hover:text-blue-700"
                  >
                    Retry or skip and enter manually
                  </button>
                )}
              </div>
              <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">E-Ticket / Itinerary (required)</p>
                    <p className="text-xs text-gray-500">PDF, JPG, PNG</p>
                  </div>
                  <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                    Upload
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      className="sr-only"
                      onChange={(e) => handleItineraryUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
                {uploadErrors.itinerary && (
                  <p className="mt-2 text-xs text-red-600">{uploadErrors.itinerary}</p>
                )}
                {uploadFiles.itinerary && (
                  <p className="mt-2 text-xs text-gray-600">Uploaded: {uploadFiles.itinerary}</p>
                )}
                <p className="mt-2 text-xs text-gray-500">Status: {uploadStatus.itinerary}</p>
                {uploadStatus.itinerary === 'error' && (
                  <button
                    type="button"
                    onClick={() => updateUploadStatus('itinerary', 'idle', null)}
                    className="mt-2 text-xs text-blue-600 hover:text-blue-700"
                  >
                    Retry or skip and enter manually
                  </button>
                )}
              </div>
              <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">Receipts (optional)</p>
                    <p className="text-xs text-gray-500">PDF, JPG, PNG, HEIC</p>
                  </div>
                  <label className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium">
                    Upload
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      multiple
                      className="sr-only"
                      // Lets a removed receipt be chosen again
                      onClick={(e) => {
                        e.currentTarget.value = '';
                      }}
                      onChange={(e) => handleReceiptFilesUpload(e.target.files)}
                    />
                  </label>
                </div>
                {uploadErrors.receipts && (
                  <p className="mt-2 text-xs text-red-600">{uploadErrors.receipts}</p>
                )}
                {(formData.receipts ?? []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(formData.receipts ?? []).map((receipt) => (
                      <span
                        key={receipt.id}
                        className="inline-flex items-center gap-1 text-xs bg-white border border-gray-200 rounded-full px-2 py-0.5 text-gray-600"
                      >
                        {receipt.fileName}
                        <RemoveReceiptButton receipt={receipt} formData={formData} setFormData={setFormData} />
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-xs text-gray-500">Status: {uploadStatus.receipts}</p>
                {uploadStatus.receipts === 'error' && (
                  <button
                    type="button"
                    onClick={() => updateUploadStatus('receipts', 'idle', null)}
                    className="mt-2 text-xs text-blue-600 hover:text-blue-700"
                  >
                    Retry or skip and enter manually
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
