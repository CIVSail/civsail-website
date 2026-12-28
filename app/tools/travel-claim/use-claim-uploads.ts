import { useState } from 'react';
import { extractTextFromPdf } from '@/lib/ocr/pdf-text';
import { parseItineraryFromOcrText, UPLOADED_LEG_ID_PREFIX } from './itinerary-parser';
import { parseReceiptText } from './receipt-parser';
import { ItineraryLeg, ReceiptItem } from './types';
import type { ClaimStepProps } from './wizard-ui';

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
  } as Record<'orders' | 'itinerary' | 'receipts', 'idle' | 'uploading' | 'extracting' | 'ready' | 'error'>);
  const [uploadErrors, setUploadErrors] = useState({
    orders: null,
    itinerary: null,
    receipts: null,
  } as Record<'orders' | 'itinerary' | 'receipts', string | null>);
  const isBusy = Object.values(uploadStatus).some(
    (status) => status === 'uploading' || status === 'extracting'
  );

  const updateUploadStatus = (
    key: 'orders' | 'itinerary' | 'receipts',
    status: 'idle' | 'uploading' | 'extracting' | 'ready' | 'error',
    error?: string | null
  ) => {
    setUploadStatus((prev) => ({ ...prev, [key]: status }));
    if (error !== undefined) {
      setUploadErrors((prev) => ({ ...prev, [key]: error }));
    }
  };

  const extractAllOcrText = async (file: File) => {
    const form = new FormData();
    form.append('files', file);

    const response = await fetch('/api/ocr/process-travel-receipt', {
      method: 'POST',
      body: form,
    });

    const payload = await response.json();
    if (!response.ok || !payload.success) {
      throw new Error(payload.error || 'OCR processing failed');
    }

    const results = (payload.results as {
      fileName: string;
      success: boolean;
      text: string;
      confidence: number;
      error?: string;
    }[]).filter((item) => item.success && item.text);

    if (results.length === 0) {
      throw new Error('We could not read this document. Try a clearer scan.');
    }

    const combinedText = results.map((item) => item.text).join('\n\n');
    const confidence = Math.round(
      results.reduce((sum, item) => sum + item.confidence, 0) / results.length
    );

    return { text: combinedText, confidence };
  };

  const applyOrdersExtraction = (rawText: string) => {
    const text = rawText.replace(/\r/g, '').trim();
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);

    const matchLineAfter = (labelRegex: RegExp): string | undefined => {
      const index = lines.findIndex((line) => labelRegex.test(line));
      if (index === -1) return undefined;
      const nextLine = lines[index + 1];
      return nextLine?.trim();
    };

    const findTokenAfter = (labelRegex: RegExp): string | undefined => {
      const index = lines.findIndex((line) => labelRegex.test(line));
      if (index === -1) return undefined;
      const candidates = lines.slice(index + 1, index + 3).filter(Boolean);
      for (const line of candidates) {
        const tokens = line.split(/\s+/).filter(Boolean);
        const token = tokens.find((value) => /^[A-Z0-9]{4,}$/.test(value));
        if (token) return token;
      }
      return undefined;
    };

    const orderNumber = findTokenAfter(/TRAVEL ORDER NUMBER/i);
    const gradeMatch = text.match(/GS-\s*(\d{1,2})/i);
    const purposeRaw = matchLineAfter(/TDY PURPOSE/i);
    const purpose = purposeRaw?.trim();

    const fromMatch = text.match(/FROM:\s*([^\n]+)/i);
    const toMatch = text.match(/TO:\s*([^\n]+)/i);

    const travelTypeMatch = text.match(/\b(CONUS|OCONUS)\b/i);
    const travelType = travelTypeMatch?.[1]?.toUpperCase() as
      | 'CONUS'
      | 'OCONUS'
      | undefined;

    setFormData((prev) => {
      const next = { ...prev };

      if (orderNumber) {
        next.authorizationNumber = orderNumber;
      }

      if (gradeMatch) {
        next.traveler = {
          ...next.traveler,
          grade: Number.parseInt(gradeMatch[1], 10),
        };
      }

      if (purpose && /TRAINING/i.test(purpose)) {
        next.purpose = 'Going to Training';
      }

      if (travelType) {
        next.travelType = travelType;
      }

      return next;
    });

    if (fromMatch?.[1] || toMatch?.[1]) {
      setProfileNotice((prev) => {
        const parts = [
          fromMatch?.[1] ? `Orders from: ${fromMatch[1].trim()}` : null,
          toMatch?.[1] ? `to: ${toMatch[1].trim()}` : null,
        ].filter(Boolean);
        if (parts.length === 0) return prev;
        const combined = parts.join(' ');
        return prev ? `${prev} · ${combined}` : combined;
      });
    }
  };

  const handleOrdersUpload = async ([file]: File[]) => {
    if (!file) return;
    updateUploadStatus('orders', 'uploading', null);
    try {
      updateUploadStatus('orders', 'extracting');
      const pdfText = await extractTextFromPdf(Buffer.from(await file.arrayBuffer()));
      applyOrdersExtraction(pdfText.trim() || (await extractAllOcrText(file)).text);
      setFormData((prev) => ({ ...prev, ordersFileName: file.name }));
      updateUploadStatus('orders', 'ready');
    } catch (err) {
      // Orders hold names, DoD IDs and travel plans, so log only the error type.
      console.error('[Orders] Read failed:', err instanceof Error ? err.name : 'Unknown');
      updateUploadStatus(
        'orders',
        'error',
        err instanceof Error
          ? err.message
          : 'We could not read this document. Try a clearer scan.'
      );
    }
  };

  const handleItineraryUpload = async ([file]: File[]) => {
    if (!file) return;
    updateUploadStatus('itinerary', 'uploading', null);

    try {
      updateUploadStatus('itinerary', 'extracting');
      const result = await extractAllOcrText(file);
      const parsed = parseItineraryFromOcrText(result.text, 0);

      setFormData((prev) => ({
        ...prev,
        itinerary: parsed.legs.length > 0 ? parsed.legs : prev.itinerary,
        itineraryFileName: file.name,
      }));

      updateUploadStatus('itinerary', 'ready');
    } catch (err) {
      updateUploadStatus(
        'itinerary',
        'error',
        err instanceof Error
          ? err.message
          : 'We could not read this document. Try a clearer scan.'
      );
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
    updateUploadStatus('receipts', 'uploading', null);
    try {
      updateUploadStatus('receipts', 'extracting');
      const parsedReceipts: ReceiptItem[] = [];
      const now = Date.now();

      const existingReceipts = formData.receipts ?? [];
      const itinerarySnapshot = formData.itinerary;

      for (const [index, file] of files.entries()) {
        const result = await extractAllOcrText(file);
        const parsed = parseReceiptText(result.text, index, result.confidence / 100);
        const receiptId = `receipt-${now}-${index}`;
        const duplicateMatch = [...existingReceipts, ...parsedReceipts].find(
          (existing) =>
            existing.vendor &&
            existing.amount !== undefined &&
            existing.date &&
            existing.vendor === parsed.merchant &&
            existing.amount === parsed.expenses[0]?.amount &&
            existing.date === parsed.expenses[0]?.date
        );

        const receiptDateRange = parsed.dateRange;
        const autoLinkedLeg = receiptDateRange
          ? itinerarySnapshot.find((leg) => {
              const startDate = leg.departureDate;
              if (!startDate) return false;
              return startDate >= receiptDateRange.start && startDate <= receiptDateRange.end;
            })
          : undefined;

        parsedReceipts.push({
          id: receiptId,
          fileName: file.name,
          vendor: parsed.merchant,
          amount: parsed.expenses[0]?.amount,
          currency: undefined,
          date: parsed.expenses[0]?.date,
          dateRange: parsed.dateRange,
          category: parsed.category,
          location: undefined,
          confidence: parsed.confidence,
          linkedLegId: autoLinkedLeg?.id ?? null,
          duplicateOf: duplicateMatch ? duplicateMatch.fileName : null,
          notes: parsed.notes,
        });
      }

      setFormData((prev) => ({
        ...prev,
        receipts: [...(prev.receipts ?? []), ...parsedReceipts],
      }));
      updateUploadStatus('receipts', 'ready');
    } catch (err) {
      updateUploadStatus(
        'receipts',
        'error',
        err instanceof Error
          ? err.message
          : 'We could not read this document. Try a clearer scan.'
      );
    }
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
