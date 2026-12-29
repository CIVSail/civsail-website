import { useState } from 'react';
import {
  applyOrders,
  DocumentFields,
  DocumentKind,
  MAX_UPLOAD_BYTES,
  toItineraryLegs,
  toReceiptItem,
  UPLOADED_LEG_ID_PREFIX,
} from './travel-documents';
import { ItineraryLeg, ReceiptItem } from './types';
import type { ClaimStepProps } from './wizard-ui';

const UNREADABLE = 'We could not read this document. Try a clearer scan, or enter the details manually.';

/** Phone photos are often over the size limit or HEIC. A JPEG copy fixes both, and drops the GPS location. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const photo = await createImageBitmap(file).catch(() => {
    throw new Error('This photo could not be opened. Save it as a JPG or PNG, or enter the details manually.');
  });
  const scale = Math.min(1, 3000 / Math.max(photo.width, photo.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(UNREADABLE);
  // JPEG has no transparency, so a clear background would turn black
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(UNREADABLE))),
      'image/jpeg',
      0.85
    )
  );
}

async function readDocument<K extends DocumentKind>(kind: K, file: File): Promise<DocumentFields<K>> {
  const upload = file.type.startsWith('image/') ? await shrinkPhoto(file) : file;
  if (upload.size > MAX_UPLOAD_BYTES) {
    throw new Error('This file is over 4 MB. Try a smaller scan, or enter the details manually.');
  }

  const form = new FormData();
  form.append('kind', kind);
  form.append('file', upload);

  const response = await fetch('/api/ocr/process-travel-receipt', {
    method: 'POST',
    body: form,
  }).catch(() => {
    throw new Error('The upload failed. Check your connection and try again, or enter the details manually.');
  });
  // Vercel's own errors aren't JSON
  const payload = await response.json().catch(() => null);
  if (!payload?.success) throw new Error(payload?.error ?? UNREADABLE);
  return payload.fields;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : UNREADABLE);

/**
 * Reads uploaded orders, itineraries and receipts into the claim.
 *
 * The page holds this instead of the Start step, so an upload keeps going, and its
 * status stays, when the mariner moves to another step.
 */
export function useClaimUploads({
  formData,
  setFormData,
  setProfileNotice,
}: ClaimStepProps & {
  setProfileNotice: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const [uploadStatus, setUploadStatus] = useState({
    orders: 'idle',
    itinerary: 'idle',
    receipts: 'idle',
  } as Record<'orders' | 'itinerary' | 'receipts', 'idle' | 'extracting' | 'ready' | 'error'>);
  const [uploadErrors, setUploadErrors] = useState({
    orders: null,
    itinerary: null,
    receipts: null,
  } as Record<'orders' | 'itinerary' | 'receipts', string | null>);
  const isBusy = Object.values(uploadStatus).some(
    (status) => status === 'extracting'
  );

  const updateUploadStatus = (
    key: 'orders' | 'itinerary' | 'receipts',
    status: 'idle' | 'extracting' | 'ready' | 'error',
    error?: string | null
  ) => {
    setUploadStatus((prev) => ({ ...prev, [key]: status }));
    if (error !== undefined) {
      setUploadErrors((prev) => ({ ...prev, [key]: error }));
    }
  };

  const handleOrdersUpload = async ([file]: File[]) => {
    if (!file) return;
    updateUploadStatus('orders', 'extracting', null);
    try {
      const orders = await readDocument('orders', file);
      setFormData((prev) => ({ ...applyOrders(prev, orders), ordersFileName: file.name }));

      const route = [
        orders.from ? `Orders from: ${orders.from}` : null,
        orders.to ? `to: ${orders.to}` : null,
      ].filter(Boolean);
      if (route.length > 0) {
        setProfileNotice((prev) => [prev, route.join(' ')].filter(Boolean).join(' · '));
      }
      updateUploadStatus('orders', 'ready');
    } catch (err) {
      updateUploadStatus('orders', 'error', messageOf(err));
    }
  };

  const handleItineraryUpload = async ([file]: File[]) => {
    if (!file) return;
    updateUploadStatus('itinerary', 'extracting', null);
    try {
      const itinerary = toItineraryLegs(await readDocument('itinerary', file));
      setFormData((prev) => ({ ...prev, itinerary, itineraryFileName: file.name }));
      updateUploadStatus('itinerary', 'ready');
    } catch (err) {
      updateUploadStatus('itinerary', 'error', messageOf(err));
    }
  };

  const removeOrders = () => {
    setFormData((prev) => ({ ...prev, ordersFileName: undefined }));
    updateUploadStatus(
      'orders',
      'idle',
      'File removed. The details it filled in are still on the Trip Info step, so check them there.'
    );
  };

  const removeItinerary = () => {
    const isFromFile = (leg: ItineraryLeg) => leg.id.startsWith(UPLOADED_LEG_ID_PREFIX);
    if (
      formData.itinerary.some(isFromFile) &&
      !confirm('Remove this file and the legs it added, with any changes you made to them?')
    ) {
      return;
    }
    setFormData((prev) => ({
      ...prev,
      itinerary: prev.itinerary.filter((leg) => !isFromFile(leg)),
      itineraryFileName: undefined,
    }));
    updateUploadStatus('itinerary', 'idle', null);
  };

  const handleReceiptFilesUpload = async (files: File[]) => {
    if (files.length === 0) return;
    updateUploadStatus('receipts', 'extracting', null);
    const results = await Promise.allSettled(files.map((file) => readDocument('receipt', file)));

    const now = Date.now();
    setFormData((prev) => {
      const receipts: ReceiptItem[] = [...(prev.receipts ?? [])];
      results.forEach((result, index) => {
        if (result.status === 'rejected') return;
        receipts.push(
          toReceiptItem(
            result.value,
            `receipt-${now}-${index}`,
            files[index].name,
            receipts,
            prev.itinerary
          )
        );
      });
      return { ...prev, receipts };
    });

    // The receipts that worked are kept, so name the ones that didn't
    const problems = results.flatMap((result, index) =>
      result.status === 'rejected' ? [`${files[index].name}: ${messageOf(result.reason)}`] : []
    );
    if (problems.length > 0) updateUploadStatus('receipts', 'error', problems.join(' '));
    else updateUploadStatus('receipts', 'ready');
  };

  return {
    uploadStatus,
    uploadErrors,
    isBusy,
    updateUploadStatus,
    handleOrdersUpload,
    handleItineraryUpload,
    handleReceiptFilesUpload,
    removeOrders,
    removeItinerary,
  };
}
