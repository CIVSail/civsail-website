'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import AuthDialog from './AuthDialog';

interface SaveToAccountProps {
  storageFolder: string;
  formLabel: string;
  generatePdf?: () => Promise<Blob | Uint8Array>;
  buttonText?: string;
  disabled?: boolean;
  /** Asked before saving */
  confirmMessage?: string;
  /** Runs once the PDF is stored. If it fails, the PDF is removed again. */
  onUploaded?: (userId: string, path: string) => Promise<void>;
  /** What to tell the user about an error, when trying again won't fix it */
  getErrorMessage?: (error: unknown) => string | undefined;
}

export default function SaveToAccount({
  storageFolder,
  formLabel,
  generatePdf,
  buttonText = `Save ${formLabel} to My Account`,
  disabled = false,
  confirmMessage,
  onUploaded,
  getErrorMessage,
}: SaveToAccountProps) {
  const [user, setUser] = useState<{
    id: string;
    email?: string | null;
  } | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showAuth, setShowAuth] = useState(false);

  const supabase = createClient();
  const pendingKey = `pending_save_${storageFolder}`;

  useEffect(() => {
    async function checkAuth() {
      const {
        data: { user: u },
      } = await supabase.auth.getUser();
      setUser(u);
      setUserLoading(false);
    }
    checkAuth();
  }, [supabase]);

  // Older versions left an unused copy of the form here
  useEffect(() => {
    try {
      localStorage.removeItem(pendingKey);
    } catch {
      // The browser blocks storage, so there is no copy
    }
  }, [pendingKey]);

  const performSave = async (userId: string) => {
    setSaving(true);
    try {
      if (!generatePdf) {
        alert('No PDF generator provided.');
        return;
      }

      const pdfBytes = await generatePdf();
      const blob = pdfBytes instanceof Blob ? pdfBytes : new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });

      const timestamp = Date.now();
      const fileName = `${formLabel.toLowerCase().replace(/\s+/g, '-')}-${timestamp}.pdf`;
      const path = `${storageFolder}/${userId}/${fileName}`;
      const file = new File([blob], fileName, { type: 'application/pdf' });

      const { error } = await supabase.storage
        .from('documents')
        .upload(path, file, { upsert: true });

      if (error) throw error;

      try {
        await onUploaded?.(userId, path);
      } catch (err) {
        await supabase.storage.from('documents').remove([path]);
        throw err;
      }

      // Anyone with this link can open the form, so it only works for an hour
      const { data: signedData } = await supabase.storage
        .from('documents')
        .createSignedUrl(path, 3600);

      if (signedData?.signedUrl) {
        window.open(signedData.signedUrl, '_blank');
      }
      setSaved(true);
    } catch (err) {
      // The message can include a file name, which can be personal, so log the cause if there is one
      console.error('Failed to save form:', (err instanceof Error && err.cause) || err);
      alert(getErrorMessage?.(err) ?? 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleButtonClick = () => {
    if (confirmMessage && !confirm(confirmMessage)) return;
    if (user) {
      performSave(user.id);
    } else {
      setShowAuth(true);
    }
  };

  if (userLoading) return null;

  if (saved) {
    return (
      <div className="bg-green-50 border border-green-200 rounded-xl p-4">
        <p className="text-sm text-green-700 font-medium">
          {formLabel} saved to your account.
        </p>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={handleButtonClick}
        disabled={saving || disabled}
        className="inline-flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium rounded-lg transition-all"
      >
        {saving ? (
          <>
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Saving...
          </>
        ) : (
          <span>{buttonText}</span>
        )}
      </button>

      {showAuth && (
        <AuthDialog
          title="Save to My Account"
          note="Your form will be saved after signing in."
          afterConfirming={`sign in and save your ${formLabel.toLowerCase()}`}
          returnPath={`/tools/${storageFolder === 'leave-chits' ? 'leave-chit' : 'travel-claim'}`}
          onClose={() => setShowAuth(false)}
          onSignedIn={(signedInUser) => {
            setUser(signedInUser);
            setShowAuth(false);
            return performSave(signedInUser.id);
          }}
        />
      )}
    </>
  );
}
