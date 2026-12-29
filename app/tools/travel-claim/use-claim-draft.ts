/**
 * Finds a saved travel claim draft when the page opens, then saves the claim as it changes.
 *
 * Every change goes to the browser first, because that works without a connection. For signed-in
 * users it then goes to the account, and the browser's copy is deleted once that has worked.
 */

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  continuesAccountDraft,
  createDraft,
  deleteAccountDraft,
  deleteBrowserDraft,
  loadAccountDraft,
  loadBrowserDraft,
  saveAccountDraft,
  saveBrowserDraft,
  type ClaimDraft,
} from './claim-draft';

type SaveStatus =
  | 'saving'
  | 'account' // Saved to the account
  | 'browser' // Guest: saved in this browser
  | 'offline' // Signed in, but only saved in this browser
  | 'conflict' // Another device saved a different draft to the account
  | 'failed'; // Not saved anywhere

const ACCOUNT_SAVE_DELAY_MS = 1500;
const SIGN_IN_CHECK_LIMIT_MS = 8000;

export function useClaimDraft(
  { currentStep, completedSteps, intakeMode, formData }: Omit<ClaimDraft, 'savedAt'>,
  restore: (draft: ClaimDraft) => void
) {
  // undefined until we know whether someone is signed in
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [checking, setChecking] = useState(true);
  const [found, setFound] = useState<{ browser: ClaimDraft | null; account: ClaimDraft | null }>({
    browser: null,
    account: null,
  });
  const [notice, setNotice] = useState<'unreadable' | 'account-unreachable' | 'delete-failed' | null>(null);
  const [resumed, setResumed] = useState(false);
  // Starts at the first change, so opening the page doesn't save an empty draft
  const [hasEdited, setHasEdited] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('saving');

  const hasEditedRef = useRef(false);
  const latest = useRef<ClaimDraft | null>(null);
  const accountVersions = useRef<string[]>([]);
  const replaceUnreadable = useRef(false);
  const hasConflict = useRef(false);
  const deleting = useRef(false);
  // Saves run one at a time, so an older one can't finish last
  const saves = useRef(Promise.resolve());

  const markEdited = () => {
    hasEditedRef.current = true;
    setHasEdited(true);
  };

  useEffect(() => {
    // Also reports sign-ins from the Save to My Account button
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    const timer = setTimeout(() => {
      setUserId((current) => (current === undefined ? null : current));
      setChecking(false);
    }, SIGN_IN_CHECK_LIMIT_MS);
    return () => {
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;

    async function findDrafts() {
      let problem: typeof notice = null;
      let browser: ReturnType<typeof loadBrowserDraft> = null;
      let account: ClaimDraft | null = null;
      let accountUnreadable = false;

      try {
        browser = loadBrowserDraft();
      } catch {
        problem = 'unreadable';
      }
      if (userId) {
        try {
          const loaded = await loadAccountDraft(createClient(), userId);
          accountUnreadable = loaded === 'unreadable';
          if (loaded === 'unreadable') problem = 'unreadable';
          else account = loaded;
        } catch {
          problem = 'account-unreachable';
        }
      }
      // Someone who signs in partway through a claim keeps working on that claim
      if (cancelled || hasEditedRef.current) return;

      replaceUnreadable.current = accountUnreadable;
      accountVersions.current = account ? [account.savedAt] : (browser?.accountVersions ?? []);
      const sameDraft = browser && account && continuesAccountDraft(browser, account);
      setFound({ browser, account: sameDraft ? null : account });
      setNotice(problem);
    }

    findDrafts().finally(() => {
      if (!cancelled) setChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!hasEdited || deleting.current) return;
    const draft = createDraft({ currentStep, completedSteps, intakeMode, formData });
    latest.current = draft;
    const inBrowser = saveBrowserDraft(draft, accountVersions.current);

    if (!userId || hasConflict.current) {
      setStatus(!inBrowser ? 'failed' : userId ? 'conflict' : 'browser');
      return;
    }

    const saveToAccount = async () => {
      if (latest.current !== draft || deleting.current || hasConflict.current) return;
      const supabase = createClient();
      try {
        if (replaceUnreadable.current) {
          await deleteAccountDraft(supabase, userId);
          replaceUnreadable.current = false;
        }
        const known = accountVersions.current;
        // Remembered before sending, in case it is saved but the reply is lost
        accountVersions.current = [...known, draft.savedAt];
        if ((await saveAccountDraft(supabase, userId, draft, known)) === 'conflict') {
          hasConflict.current = true;
          setStatus(inBrowser ? 'conflict' : 'failed');
          return;
        }
        accountVersions.current = [draft.savedAt];
        if (latest.current === draft) {
          deleteBrowserDraft();
          setStatus('account');
        }
      } catch {
        if (latest.current === draft) setStatus(inBrowser ? 'offline' : 'failed');
      }
    };

    setStatus('saving');
    const timer = setTimeout(() => {
      saves.current = saves.current.then(saveToAccount);
    }, ACCOUNT_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hasEdited, userId, currentStep, completedSteps, intakeMode, formData]);

  const resume = (draft: ClaimDraft) => {
    restore(draft);
    setFound({ browser: null, account: null });
    setResumed(true);
    markEdited();
  };

  const discard = async () => {
    if (!confirm("Delete this draft? Everything you entered will be removed. You can't undo this.")) {
      return;
    }
    deleting.current = true;
    try {
      await saves.current;
      if (userId) await deleteAccountDraft(createClient(), userId, accountVersions.current);
    } catch {
      deleting.current = false;
      setNotice('delete-failed');
      return;
    }
    deleteBrowserDraft();
    // Clears every field and upload on the page
    window.location.reload();
  };

  /** Removes the draft of a claim that is now final. Returns false if the account still has it. */
  const finish = async (finalUserId: string): Promise<boolean> => {
    deleting.current = true;
    deleteBrowserDraft();
    try {
      await saves.current;
      await deleteAccountDraft(createClient(), finalUserId, accountVersions.current);
      return true;
    } catch {
      return false;
    }
  };

  return {
    isSignedIn: Boolean(userId),
    checking,
    found,
    notice,
    resumed,
    hasEdited,
    status,
    markEdited,
    resume,
    discard,
    finish,
  };
}
