'use client';

/**
 * Travel Claim Generator - Main Page Component
 *
 * A step-by-step wizard for creating DD 1351-2 travel vouchers
 * and Comp Time for Travel request forms.
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Plane, FileText, ChevronRight } from 'lucide-react';
import { TravelClaimForm, WizardStep } from './types';
import { FieldNotices, StepIndicator, SectionCard, InfoBox, WIZARD_STEPS } from './wizard-ui';
import { IntakeStep } from './steps/IntakeStep';
import { OverviewStep } from './steps/OverviewStep';
import { ItineraryStep } from './steps/ItineraryStep';
import { ExpensesStep } from './steps/ExpensesStep';
import { CompTimeStep } from './steps/CompTimeStep';
import { ReviewStep } from './steps/ReviewStep';
import { createDraft, saveFinalClaim } from './claim-draft';
import { useClaimDraft } from './use-claim-draft';
import { useClaimUploads } from './use-claim-uploads';
import { listClaimDocuments } from './claim-documents';
import { getFieldNotices } from './field-notices';
import { FormFillError, downloadClaim } from './pdf-generator';
import { createPayClient } from '@/lib/supabase/pay-client';
import { createClient } from '@/lib/supabase/client';

const DRAFT_STATUS_TEXT = {
  saving: 'Saving draft...',
  account: 'Draft saved to your account.',
  browser: 'Draft saved in this browser.',
  offline:
    "We couldn't reach your account, so your draft is saved in this browser. We'll try again when you make a change.",
  conflict:
    'Your account has a different draft, so this one is only saved in this browser. Reload the page to choose which one to keep.',
  failed: "We can't save your draft. Download your forms before you leave this page.",
};

const DRAFT_NOTICE_TEXT = {
  unreadable: "We couldn't open your saved draft. Starting a new claim will replace it.",
  'account-unreachable':
    "We couldn't check your account for a saved draft. Reload the page to try again.",
  'delete-failed': "We couldn't delete your draft. Check your connection and try again.",
};

export default function TravelClaimGenerator() {
  // Wizard state
  const [currentStep, setCurrentStep] = useState<WizardStep>('intake');
  const [completedSteps, setCompletedSteps] = useState<WizardStep[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finalized, setFinalized] = useState<{ draftRemoved: boolean } | null>(null);

  const [intakeMode, setIntakeMode] = useState<'ocr' | 'manual' | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  // Leg editing state
  const [editingLegId, setEditingLegId] = useState<string | null>(null);
  const [editingLegFromSummary, setEditingLegFromSummary] = useState<
    string | null
  >(null);

  // Form data
  const [formData, setFormData] = useState<TravelClaimForm>({
    traveler: {
      firstName: '',
      middleInitial: '',
      lastName: '',
      grade: 7,
      position: '',
      dodId: '',
      email: '',
      phone: '',
      street: '',
      city: '',
      state: '',
      zip: '',
      isMasterOrChiefEngineer: false,
      workSchedule: '0800-1630',
    },
    tripStart: { type: 'HOR', details: '' },
    tripEnd: { type: 'Airport', details: '' },
    authorizationNumber: '',
    travelOrdersIssued: true,
    purpose: '',
    customPurpose: '',
    travelType: 'CONUS',
    receivedAdvance: false,
    advanceAmount: 0,
    itinerary: [],
    additionalExpenses: [],
    receipts: [],
  });

  const uploads = useClaimUploads({ formData, setFormData, setProfileNotice });
  const documents = listClaimDocuments(formData, uploads.files);

  const draft = useClaimDraft({ currentStep, completedSteps, intakeMode, formData }, (saved) => {
    setFormData(saved.formData);
    setCurrentStep(saved.currentStep);
    setCompletedSteps(saved.completedSteps);
    setIntakeMode(saved.intakeMode);
  });

  // Positions from Supabase
  const [positions, setPositions] = useState<string[]>([]);

// Fetch positions on mount
  useEffect(() => {
    async function loadPositions() {
    try {
      const client = createPayClient();
      const { data: jobsData, error: jobsError } = await client
        .from('jobs')
        .select('"Position Title"');
      // Supabase returns errors instead of throwing them, so the fallback below needs this
      if (jobsError) throw jobsError;
      
      if (jobsData) {
        setPositions(jobsData.map((j: { 'Position Title': string }) => j['Position Title']));
      }
    } catch (e) {
      console.warn('Could not load positions:', e);
      // Fallback
      setPositions([
        'Able Seaman', 'Boatswain', 'Chief Engineer', 'Chief Mate',
        'Chief Steward', 'Electrician', 'Master', 'Oiler', 'Other'
      ]);
    }
  }
  
  loadPositions();
}, []);

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        const { data, error } = await supabase
          .from('profiles')
          .select('first_name,last_name,ship_email,email,phone')
          .eq('user_id', user.id)
          .maybeSingle();

        if (error || !data) return;

        setFormData((prev) => {
          const next = { ...prev };
          let applied = false;

          if (!prev.traveler.firstName && data.first_name) {
            next.traveler.firstName = data.first_name;
            applied = true;
          }
          if (!prev.traveler.lastName && data.last_name) {
            next.traveler.lastName = data.last_name;
            applied = true;
          }

          const emailValue = data.ship_email || data.email;
          if (!prev.traveler.email && emailValue) {
            next.traveler.email = emailValue;
            applied = true;
          }
          if (!prev.traveler.phone && data.phone) {
            next.traveler.phone = data.phone;
            applied = true;
          }

          if (applied && isMounted) {
            setProfileNotice('Profile details loaded from your account.');
          }

          return next;
        });
      } catch (err) {
        console.warn('Failed to load profile details:', err);
      }
    }

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, []);

  // ============================================
  // NAVIGATION HANDLERS
  // ============================================

  const goToStep = (step: WizardStep) => {
    // Mark current step as completed
    if (!completedSteps.includes(currentStep)) {
      setCompletedSteps([...completedSteps, currentStep]);
    }
    setCurrentStep(step);
    setEditingLegFromSummary(null);
  };

  const goNext = () => {
    const currentIndex = WIZARD_STEPS.findIndex((s) => s.key === currentStep);
    if (currentIndex < WIZARD_STEPS.length - 1) {
      goToStep(WIZARD_STEPS[currentIndex + 1].key);
    }
  };

  const goBack = () => {
    const currentIndex = WIZARD_STEPS.findIndex((s) => s.key === currentStep);
    if (currentIndex > 0) {
      setCurrentStep(WIZARD_STEPS[currentIndex - 1].key);
    }
  };

  const editLegFromSummary = (legId: string) => {
    setEditingLegFromSummary(legId);
    setEditingLegId(legId);
    setCurrentStep('itinerary');
  };

  const returnToSummary = () => {
    setEditingLegFromSummary(null);
    setEditingLegId(null);
    setCurrentStep('review');
  };

  // ============================================
  // PDF GENERATION
  // ============================================

  const handleDownload = async () => {
    setIsGenerating(true);
    setError(null);

    try {
      await downloadClaim(formData, documents.flatMap(({ file }) => file ?? []));
    } catch (e) {
      // The message can include a file name, which can be personal, so log only the cause
      console.error('Error generating the PDF:', e instanceof FormFillError ? e.cause : e);
      setError(
        e instanceof FormFillError ? e.message : 'Failed to make your PDF. Please try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const finalizeClaim = async (userId: string, pdfPath: string) => {
    const answers = createDraft({ currentStep, completedSteps, intakeMode, formData });
    await saveFinalClaim(createClient(), userId, answers, pdfPath);
    setFinalized({ draftRemoved: await draft.finish(userId) });
  };

  // ============================================
  // RENDER STEP CONTENT
  // ============================================

  const renderStepContent = () => {
    switch (currentStep) {
      case 'intake':
        return (
          <IntakeStep
            formData={formData}
            setFormData={setFormData}
            intakeMode={intakeMode}
            setIntakeMode={setIntakeMode}
            goToStep={goToStep}
            uploads={uploads}
            isSignedIn={draft.isSignedIn}
          />
        );
      case 'overview':
        return (
          <OverviewStep
            formData={formData}
            setFormData={setFormData}
            profileNotice={profileNotice}
            positions={positions}
          />
        );
      case 'itinerary':
        return (
          <ItineraryStep
            formData={formData}
            setFormData={setFormData}
            editingLegId={editingLegId}
            setEditingLegId={setEditingLegId}
            editingFromSummary={editingLegFromSummary !== null}
            onReturnToSummary={returnToSummary}
          />
        );
      case 'expenses':
        return (
          <ExpensesStep
            formData={formData}
            setFormData={setFormData}
            isSignedIn={draft.isSignedIn}
            onReceiptFiles={uploads.handleReceiptFilesUpload}
            isReadingReceipts={uploads.uploadStatus.receipts === 'extracting'}
            receiptError={uploads.uploadErrors.receipts}
          />
        );
      case 'comptime':
        return <CompTimeStep formData={formData} />;
      case 'review':
        return (
          <ReviewStep
            formData={formData}
            documents={documents}
            uploads={uploads}
            onEditLeg={editLegFromSummary}
            onDownload={handleDownload}
            isGenerating={isGenerating}
            error={error}
            onFinalize={finalizeClaim}
          />
        );
      default:
        return null;
    }
  };

  // ============================================
  // MAIN RENDER
  // ============================================

  const foundDraft = draft.found.browser ?? draft.found.account;
  // Set when the browser and the account hold different drafts
  const otherDraft = draft.found.browser && draft.found.account;

  const formatSavedAt = (savedAt: string) =>
    new Date(savedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

  const renderDraftNotice = () =>
    draft.notice && <InfoBox type="warning">{DRAFT_NOTICE_TEXT[draft.notice]}</InfoBox>;

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-gray-50"
      // A file dropped outside an upload area would otherwise open in place of this page
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 via-blue-700 to-blue-800 text-white">
        <div className="max-w-5xl mx-auto px-4 py-8">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-white/20 rounded-xl flex items-center justify-center">
              <Plane className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold">
                Travel Claim Generator
              </h1>
              <p className="text-violet-100">
                DD 1351-2 & Comp Time for Travel Forms
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 py-8">
        {finalized ? (
          <SectionCard
            title="Your travel claim is final"
            icon={<FileText className="w-5 h-5 text-violet-600" />}
          >
            {error && (
              <div className="mb-4">
                <InfoBox type="warning">{error}</InfoBox>
              </div>
            )}
            {!finalized.draftRemoved && (
              <div className="mb-4">
                <InfoBox type="warning">
                  We couldn&apos;t delete the draft of this claim. Delete it the next time you open
                  this page.
                </InfoBox>
              </div>
            )}
            <p className="text-gray-600">
              A read-only copy of your forms is saved to your account, under Documents on your
              dashboard. To fix a mistake, copy it into a new draft there.
            </p>
            <p className="mt-2 text-gray-600">
              Your orders, itinerary and receipts aren&apos;t in that copy. Download the PDF before
              you leave this page to keep them together.
            </p>
            <p className="mt-2 text-gray-600">
              CIVSail doesn&apos;t send it to MSC. Submit it to MSC Travel (N842) with your receipts.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={handleDownload}
                disabled={isGenerating}
                className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isGenerating ? 'Making your PDF...' : 'Download PDF'}
              </button>
              <Link
                href="/dashboard"
                className="px-6 py-2 text-violet-600 border border-violet-200 rounded-lg hover:bg-violet-50 transition-colors"
              >
                Go to dashboard
              </Link>
              <button
                // Clears every field and upload on the page
                onClick={() => window.location.reload()}
                className="px-6 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Start a new claim
              </button>
            </div>
          </SectionCard>
        ) : foundDraft ? (
          <SectionCard
            title={otherDraft ? 'You have two unfinished travel claims' : 'You have an unfinished travel claim'}
            icon={<FileText className="w-5 h-5 text-violet-600" />}
          >
            {draft.notice && <div className="mb-4">{renderDraftNotice()}</div>}
            {otherDraft ? (
              <>
                <p className="text-gray-600">
                  Choose which one to keep. The other one will be replaced, and you can&apos;t undo
                  this.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    onClick={() => draft.resume(otherDraft)}
                    className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                  >
                    Keep the one in your account ({formatSavedAt(otherDraft.savedAt)})
                  </button>
                  <button
                    onClick={() => draft.resume(foundDraft)}
                    className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                  >
                    Keep the one in this browser ({formatSavedAt(foundDraft.savedAt)})
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-gray-600">
                  It was saved {draft.found.account ? 'to your account' : 'in this browser'} on{' '}
                  {formatSavedAt(foundDraft.savedAt)}. To start a new claim, delete this draft first.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    onClick={() => draft.resume(foundDraft)}
                    className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors"
                  >
                    Resume draft
                  </button>
                  <button
                    onClick={draft.discard}
                    className="px-6 py-2 text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                  >
                    Delete draft
                  </button>
                </div>
              </>
            )}
          </SectionCard>
        ) : (
          // Nothing can be typed until we know there is no draft to resume
          <div inert={draft.checking}>
          <StepIndicator
            currentStep={currentStep}
            completedSteps={completedSteps}
            onStepClick={goToStep}
          />

          {draft.notice && <div className="mb-6">{renderDraftNotice()}</div>}
          {draft.resumed && !formData.traveler.dodId && (
            <div className="mb-6">
              <InfoBox type="warning">
                For your privacy, your DoD ID isn&apos;t saved with your draft. Enter it again on the
                Trip Info step before you download your forms.
              </InfoBox>
            </div>
          )}

          <div onChange={draft.markEdited} onDrop={draft.markEdited}>
            <FieldNotices value={getFieldNotices(formData)}>{renderStepContent()}</FieldNotices>
          </div>

        {/* Navigation Buttons */}
        {!editingLegFromSummary && (
            <div className="flex justify-between mt-8">
               <button
                 onClick={goBack}
                 disabled={currentStep === 'intake'}
                 className="px-6 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
               >
                ← Back
              </button>

              {currentStep !== 'review' && (
                <button
                  onClick={goNext}
                  disabled={currentStep === 'intake' && uploads.isBusy}
                  className="px-6 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Next Step
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {draft.hasEdited && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-gray-500">
              <span role="status">
                {DRAFT_STATUS_TEXT[draft.status]}
              </span>
              <button onClick={draft.discard} className="text-red-600 hover:text-red-700 underline">
                Delete draft
              </button>
            </div>
          )}
          </div>
        )}
      </div>
    </div>
  );
}
