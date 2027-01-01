import { useRef, useState } from 'react';
import {
  ClaimFiles,
  EXTRA_FILE_PREFIX,
  findCopy,
  listClaimDocuments,
  RECEIPT_PREFIX,
} from './claim-documents';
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
async function shrinkPhoto(file: File): Promise<File> {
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
      (blob) =>
        blob
          ? resolve(new File([blob], file.name, { type: 'image/jpeg' }))
          : reject(new Error(UNREADABLE)),
      'image/jpeg',
      0.85
    )
  );
}

// Windows gives HEIC photos no type, so anything that isn't a PDF is opened as a photo
const prepareFile = async (file: File) =>
  file.type === 'application/pdf' ? file : shrinkPhoto(file);

async function readDocument<K extends DocumentKind>(
  kind: K,
  upload: File
): Promise<DocumentFields<K>> {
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

/** Gives each new file its own key */
const toClaimFiles = (prefix: string, files: File[]): ClaimFiles => {
  const now = Date.now();
  return Object.fromEntries(files.map((file, index) => [`${prefix}${now}-${index}`, file]));
};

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
  const [files, setFiles] = useState<ClaimFiles>({});
  // Receipts still being read, so choosing one again while waiting is caught
  const receiptsBeingRead = useRef<ClaimFiles>({});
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
      const upload = await prepareFile(file);
      const orders = await readDocument('orders', upload);
      setFiles((prev) => ({ ...prev, orders: upload }));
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
      const upload = await prepareFile(file);
      const itinerary = toItineraryLegs(await readDocument('itinerary', upload));
      setFiles((prev) => ({ ...prev, itinerary: upload }));
      setFormData((prev) => ({ ...prev, itinerary, itineraryFileName: file.name }));
      updateUploadStatus('itinerary', 'ready');
    } catch (err) {
      updateUploadStatus('itinerary', 'error', messageOf(err));
    }
  };

  /**
   * Gets files ready, and leaves out exact copies of ones already added.
   *
   * A receipt can still match the orders or itinerary, because a ticket can be both and is read
   * differently for each.
   */
  const prepareFiles = async (chosen: ClaimFiles) => {
    const added: ClaimFiles = { ...receiptsBeingRead.current };
    // Skips files whose receipt was removed
    for (const { slot, file } of listClaimDocuments(formData, files)) if (file) added[slot] = file;

    const ready: ClaimFiles = {};
    const problems: string[] = [];
    // One at a time, so copies chosen together are caught too
    for (const [slot, file] of Object.entries(chosen)) {
      try {
        const prepared = await prepareFile(file);
        const copy = await findCopy(
          prepared,
          Object.entries({ ...added, ...ready })
            .filter(
              ([other]) =>
                slot.startsWith(EXTRA_FILE_PREFIX) ||
                (slot.startsWith(RECEIPT_PREFIX) && other.startsWith(RECEIPT_PREFIX))
            )
            .map(([, otherFile]) => otherFile)
        );
        if (copy) throw new Error(`This file is already added as ${copy.name}.`);
        ready[slot] = prepared;
      } catch (err) {
        problems.push(`${file.name}: ${messageOf(err)}`);
      }
    }
    return { ready, problems };
  };

  /** Adds files to the claim's PDF without reading them, so they never leave the browser */
  const attachFiles = async (chosen: ClaimFiles) => {
    const { ready, problems } = await prepareFiles(chosen);
    setFiles((prev) => ({ ...prev, ...ready }));
    if (problems.length > 0) throw new Error(problems.join(' '));
  };

  const attachExtraFiles = (extraFiles: File[]) =>
    attachFiles(toClaimFiles(EXTRA_FILE_PREFIX, extraFiles));

  const detachFile = (slot: string) => {
    setFiles((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
  };

  const removeOrders = () => {
    detachFile('orders');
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
    detachFile('itinerary');
    setFormData((prev) => ({
      ...prev,
      itinerary: prev.itinerary.filter((leg) => !isFromFile(leg)),
      itineraryFileName: undefined,
    }));
    updateUploadStatus('itinerary', 'idle', null);
  };

  const handleReceiptFilesUpload = async (receiptFiles: File[]) => {
    if (receiptFiles.length === 0) return;
    updateUploadStatus('receipts', 'extracting', null);
    const { ready, problems } = await prepareFiles(toClaimFiles(RECEIPT_PREFIX, receiptFiles));
    Object.assign(receiptsBeingRead.current, ready);
    const uploads = Object.entries(ready);
    const results = await Promise.allSettled(
      uploads.map(([, upload]) => readDocument('receipt', upload))
    );

    uploads.forEach(([id]) => delete receiptsBeingRead.current[id]);
    setFiles((prev) => ({
      ...prev,
      ...Object.fromEntries(uploads.filter((_, index) => results[index].status === 'fulfilled')),
    }));
    setFormData((prev) => {
      const receipts: ReceiptItem[] = [...(prev.receipts ?? [])];
      results.forEach((result, index) => {
        if (result.status === 'rejected') return;
        const [id, upload] = uploads[index];
        receipts.push(toReceiptItem(result.value, id, upload.name, receipts, prev.itinerary));
      });
      return { ...prev, receipts };
    });

    // The receipts that worked are kept, so name the ones that didn't
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        problems.push(`${uploads[index][1].name}: ${messageOf(result.reason)}`);
      }
    });
    if (problems.length > 0) updateUploadStatus('receipts', 'error', problems.join(' '));
    else updateUploadStatus('receipts', 'ready');
  };

  return {
    uploadStatus,
    uploadErrors,
    isBusy,
    files,
    attachFiles,
    attachExtraFiles,
    detachFile,
    updateUploadStatus,
    handleOrdersUpload,
    handleItineraryUpload,
    handleReceiptFilesUpload,
    removeOrders,
    removeItinerary,
  };
}
