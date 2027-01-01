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
import {
  careerTargetLabel,
  hasDetailedRoadmap,
  isDeckOfficerLicense,
} from '@/lib/constants/career-targets';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface CareerPathViewProps {
  /** Opens the career goal form. When omitted, the empty state links to the dashboard. */
  onSetGoal?: () => void;
}

export function CareerPathView({ onSetGoal }: CareerPathViewProps = {}) {
  const supabase = createClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // The saved goal; null until loaded. Drives which message or roadmap shows.
  const [goal, setGoal] = useState<{
    current: string | null;
    target: string | null;
  } | null>(null);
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

      const current = goalData?.current_credential ?? null;
      const target = goalData?.target_credential ?? null;
      setGoal({ current, target });

      // Only build a roadmap the engine can actually evaluate; every other
      // goal gets an honest message instead of a guessed path.
      if (!hasDetailedRoadmap(current, target)) {
        setEvaluation(null);
        return;
      }

      const currentCredential = current as CredentialLevel;
      const targetCredential = target as CredentialLevel;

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

  // No goal saved yet
  if (!goal?.target) {
    return (
      <GoalMessage
        title="Set your career goal to see your roadmap"
        body="Tell us the position you're working toward. Your roadmap is built from your own goal and records, never from assumptions."
        buttonLabel="Set my career goal"
        onSetGoal={onSetGoal}
      />
    );
  }

  // Chose "Not sure yet" — a valid answer, not an error
  if (goal.target === 'not_sure') {
    return (
      <GoalMessage
        title="Still deciding? That's fine."
        body="When you pick a position to work toward, your roadmap will show the steps to get there. Keep adding your credentials and sea service in the meantime: they'll count toward whatever you choose."
        buttonLabel="Choose a goal"
        onSetGoal={onSetGoal}
      />
    );
  }

  const isDeckOfficerGoal = isDeckOfficerLicense(goal.target);

  // A goal the roadmap engine can't evaluate yet
  if (!hasDetailedRoadmap(goal.current, goal.target)) {
    return (
      <GoalMessage
        title={`Your goal: ${careerTargetLabel(goal.target)}`}
        body={
          isDeckOfficerGoal && !goal.current
            ? "Add the license you hold now and we'll build your step-by-step roadmap."
            : "Step-by-step roadmaps currently cover deck officer upgrades (Third Mate to Master). We're working on this goal. Meanwhile, keep your credentials and sea service up to date here so your roadmap is ready when it arrives."
        }
        buttonLabel={
          isDeckOfficerGoal && !goal.current
            ? 'Add my current license'
            : 'Change my goal'
        }
        onSetGoal={onSetGoal}
      />
    );
  }

  if (!evaluation) {
    return (
      <div className="container mx-auto py-8">
        <Alert>
          <AlertDescription>
            No career path configured. Please set up your career goals in
            settings.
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
/**
 * A short message card with one action, used when there's no roadmap to show.
 * The button opens the goal form (inside the dashboard) or links to it.
 */
function GoalMessage({
  title,
  body,
  buttonLabel,
  onSetGoal,
}: {
  title: string;
  body: string;
  buttonLabel: string;
  onSetGoal?: () => void;
}) {
  const buttonClass =
    'inline-block mt-6 px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors';
  return (
    <div className="container mx-auto py-8">
      <div className="bg-white rounded-2xl shadow-lg p-8 text-center max-w-xl mx-auto">
        <h2 className="text-xl font-semibold text-gray-900">{title}</h2>
        <p className="text-gray-600 mt-2">{body}</p>
        {onSetGoal ? (
          <button type="button" onClick={onSetGoal} className={buttonClass}>
            {buttonLabel}
          </button>
        ) : (
          <a href="/dashboard" className={buttonClass}>
            {buttonLabel}
          </a>
        )}
      </div>
    </div>
  );
}
