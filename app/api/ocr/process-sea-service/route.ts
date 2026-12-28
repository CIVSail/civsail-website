// app/api/ocr/process-sea-service/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { extractTextFromDocument } from '@/lib/ocr/google-vision';
import { parseSeaServiceLetter } from '@/lib/utils/sea-service-parser';
import { buildSeaServiceRecord } from '@/lib/ocr/sea-service-record';

/**
 * POST /api/ocr/process-sea-service
 * Process uploaded sea service letters with OCR
 * 
 * Handles:
 * - Image files (.png, .jpeg, .jpg) → OCR + parse + save
 * - PDF files → Accept but flag for manual entry
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    
    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Parse form data
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const storagePath = formData.get('storagePath') as string;

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file provided' },
        { status: 400 }
      );
    }

    // Check file type
    const fileType = file.type;
    const fileName = file.name.toLowerCase();
    const isPDF = fileType === 'application/pdf' || fileName.endsWith('.pdf');

    // If PDF, return special response indicating manual entry needed
    if (isPDF) {
      return NextResponse.json({
        success: false,
        isPDF: true,
        fileName: file.name,
        message: 'PDF files cannot be processed automatically. Please enter data manually or re-upload as an image.',
        error: 'PDF_NOT_SUPPORTED',
      });
    }

    // Verify it's an image
    if (!fileType.startsWith('image/')) {
      return NextResponse.json(
        { success: false, error: 'Only image files (.png, .jpeg, .jpg) are supported for OCR' },
        { status: 400 }
      );
    }

    // Convert file to buffer for OCR
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Step 1: OCR extraction
    console.log('[OCR] Processing image:', file.name);
    const ocrResult = await extractTextFromDocument(buffer, fileType);

    if (!ocrResult.success || !ocrResult.text) {
      return NextResponse.json({
        success: false,
        error: ocrResult.error || 'Failed to extract text from image',
        ocrConfidence: ocrResult.confidence,
      });
    }

    console.log('[OCR] Extracted text length:', ocrResult.text.length);
    console.log('[OCR] Confidence:', ocrResult.confidence);

    // Step 2: Parse sea service data
    const parseResult = parseSeaServiceLetter(ocrResult.text);
    
    console.log('[Parser] Found', parseResult.servicePeriods.length, 'service periods');
    console.log('[Parser] Overall confidence:', parseResult.overallConfidence);
    console.log('[Parser] Needs review:', parseResult.needsManualReview);

    if (parseResult.servicePeriods.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'No service periods found in document. Please try manual entry.',
        rawText: parseResult.rawText,
        needsReview: true,
      });
    }

    // Step 3: Check for duplicates and save to database
    const insertedPeriods = [];
    const duplicates = [];
    let failedCount = 0;

    for (const period of parseResult.servicePeriods) {
      const dbRecord = buildSeaServiceRecord(period, user.id, storagePath);

      // Skip if missing critical data (vessel or dates)
      if (!dbRecord) {
        console.log('[Parser] Skipping incomplete period');
        continue;
      }

      // Check for existing period (duplicate detection)
      const { data: existing } = await supabase
        .from('sea_service')
        .select('id')
        .eq('user_id', user.id)
        .eq('vessel_name', dbRecord.vessel_name)
        .eq('sign_on_date', dbRecord.sign_on_date)
        .eq('sign_off_date', dbRecord.sign_off_date)
        .maybeSingle();

      if (existing) {
        console.log('[DB] Duplicate found, skipping');
        duplicates.push(period);
        continue;
      }

      // Insert into database
      const { data: inserted, error: insertError } = await supabase
        .from('sea_service')
        .insert([dbRecord])
        .select()
        .single();

      if (insertError) {
        // Log the database's reason (code + message), not the record itself,
        // so the mariner's details stay out of the logs.
        console.error('[DB] Insert error:', insertError.code, insertError.message);
        failedCount++;
        continue;
      }

      console.log('[DB] Inserted period:', inserted.id);
      insertedPeriods.push(inserted);
    }

    // Return results
    return NextResponse.json({
      success: true,
      servicePeriods: {
        extracted: parseResult.servicePeriods.length,
        inserted: insertedPeriods.length,
        duplicates: duplicates.length,
        failed: failedCount,
      },
      periods: insertedPeriods,
      needsReview: parseResult.needsManualReview,
      ocrConfidence: ocrResult.confidence,
      message: insertedPeriods.length > 0
        ? `Successfully processed ${insertedPeriods.length} service period(s)` +
          (failedCount > 0 ? `; ${failedCount} could not be saved, please add them manually` : '')
        : failedCount > 0
        ? `${failedCount} service period(s) could not be saved. Please add them manually.`
        : duplicates.length > 0
        ? 'All periods were duplicates (already in your ledger)'
        : 'No valid periods could be extracted',
    });

  } catch (error) {
    console.error('[OCR API] Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Internal server error' 
      },
      { status: 500 }
    );
  }
}