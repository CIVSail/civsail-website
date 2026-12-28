import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { submitNMCForm } from '@/lib/utils/nmc-form';
import { MMC_REF_NUMBER_LENGTH } from '@/lib/utils/mmc';

/**
 * POST /api/nmc-lookup
 * Trigger NMC verification for a user
 * 
 * Body: {
 *   refNumber: string,
 *   lastName: string,
 *   verificationType: 'onboarding' | 're-verification' | 'upgrade'
 * }
 */

// Use default resend receiving address bc it cost money to add the subdomain to resend
const SEND_TO_EMAIL = 'credentials@uuseluagra.resend.app'; 

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    
    // Get authenticated user
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    // Parse request body
    const { refNumber, lastName, verificationType = 'onboarding' } = await request.json();

    const normalizedRefNumber = String(refNumber || '')
      .replace(/\D/g, '')
      .trim();
    
    if (!normalizedRefNumber || !lastName) {
      return NextResponse.json(
        { ok: false, error: 'Missing refNumber or lastName' },
        { status: 400 }
      );
    }

    // Don't send the NMC a number that can't be right: the lookup would only
    // fail, and the user would find out much later.
    if (normalizedRefNumber.length !== MMC_REF_NUMBER_LENGTH) {
      return NextResponse.json(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: `Reference numbers are ${MMC_REF_NUMBER_LENGTH} digits. Please check the number on your MMC.`,
        },
        { status: 400 }
      );
    }
    
    // Check if there's already a pending verification
    const { data: existingVerification } = await supabase
      .from('nmc_verifications')
      .select('id, status')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .single();
    
    if (existingVerification) {
      return NextResponse.json({
        ok: true,
        message: 'Verification already in progress',
        verificationId: existingVerification.id
      });
    }
    
    // Send the NMC credential verification form first. If it can't be sent
    // (NMC site down, ship WiFi drop), we say so right away instead of showing
    // "verifying..." for 48 hours: no reply email can arrive for a form that
    // was never submitted. Nothing is saved, so the user can simply retry.
    const formResult = await submitNMCForm(lastName, normalizedRefNumber, SEND_TO_EMAIL);
    if (!formResult.ok) {
      console.error('[nmc-lookup] NMC form submission failed:', formResult.error);
      return NextResponse.json(
        {
          ok: false,
          code: 'NMC_UNAVAILABLE',
          error:
            "We couldn't reach the National Maritime Center right now. Please try again in a few minutes.",
        },
        { status: 502 }
      );
    }

    // Create new verification request
    const { data: verification, error: insertError } = await supabase
      .from('nmc_verifications')
      .insert({
        user_id: user.id,
        ref_number: normalizedRefNumber,
        last_name: lastName,
        verification_type: verificationType,
        status: 'pending',
        requested_at: new Date().toISOString(),
        check_count: 0
      })
      .select()
      .single();
    
    if (insertError) {
      console.error('Error creating verification:', insertError);
      return NextResponse.json(
        { ok: false, error: 'Failed to create verification request' },
        { status: 500 }
      );
    }
    
    // Update profile verification status
    await supabase
      .from('profiles')
      .update({ 
        nmc_verification_status: 'pending',
        ref_number: normalizedRefNumber 
      })
      .eq('user_id', user.id);
    
    return NextResponse.json({
      ok: true,
      message: 'Verification requested. We\'ll check for your credentials in the next few minutes.',
      verificationId: verification.id
    });
    
  } catch (error) {
    console.error('Error in nmc-lookup:', error);
    return NextResponse.json(
      { ok: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
