'use client';

/**
 * @file CareerPathView.tsx
 * @description The career roadmap: current license to target, with progress
 *              from the mariner's own sea service and training records.
 *              Used by the dashboard's Career Path tab and the /career-path page.
 */

import React, { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { User } from '@supabase/supabase-js';
import { CareerPathLadder } from '@/components/career-navigator/CareerPathLadder';
import { StepDetailModal } from '@/components/career-navigator/StepDetailModal';
import { QualifyingShipsSection } from '@/components/career-navigator/QualifyingShipsSection';
import { evaluateCareerPath } from '@/lib/career-navigator/career-path-evaluator';
import { findQualifyingShips } from '@/lib/career-navigator/ship-matcher';
import { CareerPathEvaluation, UpgradeProgress, CredentialLevel, Ship } from '@/types/career-navigator';
import { SeaServicePeriod } from '@/types/sea-service';
import { Loader2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface CareerPathViewProps {
  /** Opens the career goal form. When omitted, the empty state links to the dashboard. */
  onSetGoal?: () => void;
}

export function CareerPathView({ onSetGoal }: CareerPathViewProps = {}) {
  const supabase = createClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasGoal, setHasGoal] = useState(true);
  const [evaluation, setEvaluation] = useState<CareerPathEvaluation | null>(null);
  const [qualifyingShips, setQualifyingShips] = useState<Ship[]>([]);
  const [selectedStep, setSelectedStep] = useState<UpgradeProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Get current user
  useEffect(() => {
    async function getUser() {
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);
      if (!user) {
        setLoading(false);
      }
    }
    getUser();
  }, []);

  // Load career path when user is available
  useEffect(() => {
    if (user) {
      loadCareerPath();
    }
  }, [user]);

  async function loadCareerPath() {
    if (!user) return;

    try {
      setLoading(true);
      setError(null);

      // Load the user's career goal. Without one we show nothing rather than
      // guess: a made-up starting license would show a roadmap that isn't theirs.
      const { data: goalData } = await supabase
        .from('career_goals')
        .select('current_credential, target_credential')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!goalData?.current_credential || !goalData?.target_credential) {
        setHasGoal(false);
        setEvaluation(null);
        return;
      }
      setHasGoal(true);

      const currentCredential: CredentialLevel = goalData.current_credential;
      const targetCredential: CredentialLevel = goalData.target_credential;

      // Load sea service
      const { data: seaServiceData } = await supabase
        .from('sea_service')
        .select('*')
        .eq('user_id', user.id)
        .order('sign_on_date', { ascending: false });

      // Load training certificates
      const { data: certificatesData } = await supabase
        .from('training_certificates')
        .select('*')
        .eq('user_id', user.id);

      // Load user profile for sea_days_per_year
      const { data: profileData } = await supabase
        .from('profiles')
        .select('sea_days_per_year')
        .eq('user_id', user.id)
        .single();

      const seaDaysPerYear = profileData?.sea_days_per_year || 200;

      // Evaluate career path
      const pathEvaluation = evaluateCareerPath(
        user.id,
        currentCredential,
        targetCredential,
        seaServiceData as SeaServicePeriod[] || [],
        certificatesData || [],
        seaDaysPerYear
      );

      setEvaluation(pathEvaluation);

      // Load qualifying ships
      const { data: shipsData } = await supabase
        .from('ships')
        .select('*');

      if (shipsData) {
        const matched = findQualifyingShips(shipsData as Ship[], targetCredential, 12);
        setQualifyingShips(matched);
      }

    } catch (err) {
      console.error('Error loading career path:', err);
      setError('Failed to load career path. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto py-8">
        <Alert>
          <AlertDescription>Please sign in to view your career path.</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto py-8">
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!hasGoal) {
    return (
      <div className="container mx-auto py-8">
        <div className="bg-white rounded-2xl shadow-lg p-8 text-center max-w-xl mx-auto">
          <h2 className="text-xl font-semibold text-gray-900">
            Set your career goal to see your roadmap
          </h2>
          <p className="text-gray-600 mt-2">
            Tell us the license you hold now and the one you&apos;re working
            toward. Your roadmap is built from your own goal and records,
            never from assumptions.
          </p>
          {onSetGoal ? (
            <button
              type="button"
              onClick={onSetGoal}
              className="mt-6 px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors"
            >
              Set my career goal
            </button>
          ) : (
            <a
              href="/dashboard"
              className="inline-block mt-6 px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors"
            >
              Set my career goal
            </a>
          )}
        </div>
      </div>
    );
  }

  if (!evaluation) {
    return (
      <div className="container mx-auto py-8">
        <Alert>
          <AlertDescription>
            No career path configured. Please set up your career goals in settings.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 space-y-8">
      <CareerPathLadder 
        evaluation={evaluation} 
        onStepClick={setSelectedStep}
      />

      <QualifyingShipsSection ships={qualifyingShips} />

      <StepDetailModal
        step={selectedStep}
        open={!!selectedStep}
        onClose={() => setSelectedStep(null)}
      />
    </div>
  );
}