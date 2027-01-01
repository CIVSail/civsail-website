/** Which documents go in the claim's PDF, and in what order. */

import { TravelClaimForm } from './types';

/**
 * The chosen files, by what they are: 'orders', 'itinerary', a receipt's id, or an extra file.
 * They only last while the page is open. Drafts keep their names, not the files.
 */
export type ClaimFiles = Record<string, File>;

export const RECEIPT_PREFIX = 'receipt-';
export const EXTRA_FILE_PREFIX = 'extra-';

export interface ClaimDocument {
  /** Key in ClaimFiles */
  slot: string;
  label: string;
  /** Set when this was uploaded before, even if the file is gone now */
  uploadedName?: string;
  file?: File;
}

/** Finds a file with exactly the same contents, whatever it's called */
export async function findCopy(file: File, others: File[]): Promise<File | undefined> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  for (const other of others.filter(({ size }) => size === file.size)) {
    const otherBytes = new Uint8Array(await other.arrayBuffer());
    if (bytes.every((byte, i) => byte === otherBytes[i])) return other;
  }
  return undefined;
}

/** In the order they go in the PDF. Ones without a file are missing. */
export function listClaimDocuments(formData: TravelClaimForm, files: ClaimFiles): ClaimDocument[] {
  const documents: ClaimDocument[] = [
    { slot: 'orders', label: 'Orders', uploadedName: formData.ordersFileName },
    { slot: 'itinerary', label: 'Itinerary', uploadedName: formData.itineraryFileName },
    ...(formData.receipts ?? []).map((receipt) => ({
      slot: receipt.id,
      label: 'Receipt',
      uploadedName: receipt.fileName,
    })),
    ...Object.keys(files)
      .filter((slot) => slot.startsWith(EXTRA_FILE_PREFIX))
      .map((slot) => ({ slot, label: 'Other document' })),
  ];
  return documents
    .map((document) => ({ ...document, file: files[document.slot] }))
    .filter(({ slot, file }) => slot !== 'orders' || formData.travelOrdersIssued || file);
}
