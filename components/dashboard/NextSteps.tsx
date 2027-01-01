/**
 * @file NextSteps.tsx
 * @description "Finish setting up" checklist at the top of Personal Info.
 *
 * @purpose The onboarding & dashboard brief asks setup to hand off to the
 *          dashboard "with clear next steps for incomplete profiles". Setup is
 *          deliberately short, so most users land here with gaps; this tells
 *          them what to add next and takes them there in one click.
 *
 * Steps only appear when they apply: someone who said "Not yet" to having an
 * MMC isn't asked for expiration dates or sea service they can't have.
 * Progress is a count ("2 of 4 done"), not a percentage: the brief warns
 * against percentages that hide what's missing.
 *
 * @example
 * <NextSteps profile={profile} careerGoal={careerGoal}
 *   seaServiceCount={periods.length} onGo={(tab, anchor) => ...} />
 */
'use client';

import type { Profile } from '@/types/database';

/** Where a step's button takes the user: a dashboard tab, optionally a section. */
export interface StepDestination {
  tab: 'info' | 'credentials' | 'seaService';
  /** id of an element to scroll to after switching tabs */
  anchorId?: string;
}

export interface NextStep {
  id: string;
  label: string;
  description: string;
  done: boolean;
  action: string;
  destination: StepDestination;
}

type ProfileFields = Pick<
  Profile,
  'has_mmc' | 'ref_number' | 'nmc_verification_status' | 'mmc_exp' | 'medical_exp'
>;

/**
 * The steps that apply to this user, in the order worth doing them.
 * Pure function so the rules are easy to read and change.
 */
export function getNextSteps(
  profile: ProfileFields,
  careerGoal: { target_credential?: string | null } | null,
  seaServiceCount: number
): NextStep[] {
  const steps: NextStep[] = [];
  const hasMmc = profile.has_mmc === true;
  const status = profile.nmc_verification_status;

  if (hasMmc) {
    steps.push({
      id: 'ref_number',
      label: 'Add your MMC reference number',
      description: 'It lets us pull your credentials from the Coast Guard.',
      done: !!profile.ref_number,
      action: 'Add number',
      destination: { tab: 'info', anchorId: 'contact-information' },
    });
  }

  if (hasMmc && profile.ref_number) {
    steps.push({
      id: 'nmc',
      label: 'Verify your credentials with the NMC',
      description: 'Your endorsements fill in automatically once verified.',
      // Pending counts as done: there's nothing for the user to do but wait
      done:
        status === 'verified' ||
        status === 'verified_needs_review' ||
        status === 'pending',
      action: 'Go to Credentials',
      destination: { tab: 'credentials' },
    });
  }

  steps.push({
    id: 'goal',
    label: 'Set your career goal',
    description: 'Your roadmap is built toward the position you choose.',
    // "Not sure yet" is a real answer, so it counts as done
    done: !!careerGoal?.target_credential,
    action: 'Set goal',
    destination: { tab: 'info', anchorId: 'career-goals' },
  });

  if (hasMmc) {
    steps.push({
      id: 'expirations',
      label: 'Add your credential expiration dates',
      description: "We'll warn you well before anything expires.",
      done: !!(profile.mmc_exp || profile.medical_exp),
      action: 'Add dates',
      destination: { tab: 'info', anchorId: 'credential-expirations' },
    });

    steps.push({
      id: 'sea_service',
      label: 'Add your sea service',
      description: 'Upload a sea service letter or enter a period by hand.',
      done: seaServiceCount > 0,
      action: 'Add sea service',
      destination: { tab: 'seaService' },
    });
  }

  return steps;
}

interface NextStepsProps {
  profile: ProfileFields;
  careerGoal: { target_credential?: string | null } | null;
  seaServiceCount: number;
  onGo: (destination: StepDestination) => void;
}

export default function NextSteps({
  profile,
  careerGoal,
  seaServiceCount,
  onGo,
}: NextStepsProps) {
  const steps = getNextSteps(profile, careerGoal, seaServiceCount);
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  return (
    <section
      aria-labelledby="next-steps-heading"
      className="bg-white rounded-2xl shadow-lg p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="next-steps-heading" className="text-2xl font-semibold">
          Finish setting up
        </h2>
        <p className="text-sm font-medium text-gray-600">
          {doneCount} of {steps.length} done
        </p>
      </div>
      <p className="text-sm text-gray-600 mt-1">
        Your dashboard works now. Each step below makes it more useful.
      </p>

      <ol className="mt-5 space-y-3">
        {steps.map((step) => (
          <li
            key={step.id}
            className={`flex items-start gap-3 rounded-lg p-4 ${
              step.done ? 'bg-green-50' : 'bg-gray-50'
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                step.done
                  ? 'bg-green-500 text-white'
                  : 'border-2 border-gray-300 text-transparent'
              }`}
            >
              ✓
            </span>
            <div className="flex-1 min-w-0">
              <p
                className={`font-medium ${
                  step.done ? 'text-green-900 line-through' : 'text-gray-900'
                }`}
              >
                {step.label}
                <span className="sr-only">{step.done ? ' (done)' : ' (to do)'}</span>
              </p>
              {!step.done && (
                <p className="text-sm text-gray-600 mt-0.5">{step.description}</p>
              )}
            </div>
            {!step.done && (
              <button
                type="button"
                onClick={() => onGo(step.destination)}
                className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                {step.action}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
