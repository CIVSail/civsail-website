'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  copyToDraft,
  deleteFinalClaim,
  type FinalClaim,
} from '@/app/tools/travel-claim/claim-draft';
import { getClaimFileName } from '@/app/tools/travel-claim/claim-documents';

function claimTitle({ answers }: FinalClaim): string {
  if (!answers) return 'Travel claim';
  const { itinerary } = answers.formData;
  const from = itinerary[0]?.from.details;
  const to = itinerary[itinerary.length - 1]?.to.details;
  return from && to ? `${from} to ${to}` : 'Travel claim';
}

/** Finished travel claims. They can be downloaded, copied or deleted, but not changed. */
export default function FinalTravelClaims({
  claims,
  userId,
  onChange,
}: {
  claims: FinalClaim[];
  userId: string;
  onChange: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  const run = async (claim: FinalClaim, action: () => Promise<string | void>, failed: string) => {
    setBusyId(claim.id);
    setError(null);
    try {
      setError((await action()) ?? null);
    } catch {
      setError(failed);
    } finally {
      setBusyId(null);
    }
  };

  const download = (claim: FinalClaim) =>
    run(
      claim,
      async () => {
        const { data, error: downloadError } = await supabase.storage
          .from('documents')
          .download(claim.packagePath);
        if (downloadError) throw downloadError;
        const url = URL.createObjectURL(data);
        const a = document.createElement('a');
        a.href = url;
        a.download = claim.answers
          ? getClaimFileName(claim.answers.formData, new Date(claim.finalizedAt))
          : 'travel-claim.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      },
      "We couldn't download this claim. Check your connection and try again."
    );

  const copy = (claim: FinalClaim) =>
    run(
      claim,
      async () => {
        if (!claim.answers) return;
        if ((await copyToDraft(supabase, userId, claim.answers)) === 'conflict') {
          return 'You already have an unfinished travel claim. Finish or delete it before you copy this one.';
        }
        router.push('/tools/travel-claim');
      },
      "We couldn't copy this claim. Check your connection and try again."
    );

  const remove = (claim: FinalClaim) => {
    if (!confirm("Delete this final claim and its PDF? You can't undo this.")) return;
    run(
      claim,
      async () => {
        try {
          await deleteFinalClaim(supabase, claim);
        } finally {
          await onChange();
        }
      },
      "We couldn't delete all of this claim. Check your connection and try again."
    );
  };

  if (claims.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl shadow-lg p-6">
      <h2 className="text-xl font-semibold text-gray-900">Final Travel Claims</h2>
      <p className="text-sm text-gray-600 mt-1 mb-4">
        These are read-only. To fix a mistake, copy the claim into a new draft and add its documents
        again.
      </p>
      {error && (
        <p role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="space-y-2">
        {claims.map((claim) => (
          <li
            key={claim.id}
            className="flex flex-wrap items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 break-words">{claimTitle(claim)}</p>
              <p className="text-xs text-gray-500">
                Finalized {new Date(claim.finalizedAt).toLocaleDateString()}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => download(claim)}
                disabled={busyId !== null}
                className="px-3 py-1 text-sm text-blue-600 hover:text-blue-800 font-medium disabled:opacity-50"
              >
                Download
              </button>
              {claim.answers && (
                <button
                  onClick={() => copy(claim)}
                  disabled={busyId !== null}
                  className="px-3 py-1 text-sm text-blue-600 hover:text-blue-800 font-medium disabled:opacity-50"
                >
                  Copy to new draft
                </button>
              )}
              <button
                onClick={() => remove(claim)}
                disabled={busyId !== null}
                className="px-3 py-1 text-sm text-red-600 hover:text-red-800 font-medium disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
