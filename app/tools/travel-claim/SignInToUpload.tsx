import { useState } from 'react';
import AuthDialog from '@/components/tools/AuthDialog';

/** Shown to guests in place of an upload area. The page swaps it out once they sign in. */
export function SignInToUpload() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="border border-dashed border-gray-300 rounded-xl p-5 bg-gray-50">
      <p className="text-sm font-medium text-gray-900">
        Sign in or create a free account to upload documents
      </p>
      <p className="mt-1 text-sm text-gray-600">
        You can also enter everything by hand without an account.
      </p>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
      >
        Sign in or create an account
      </button>
      {isOpen && (
        // The page treats a change in a step as an edit to the claim, and this isn't one
        <div onChange={(e) => e.stopPropagation()}>
          <AuthDialog
            title="Sign In to Upload"
            note="You'll stay on this page, and your claim stays as it is."
            afterConfirming="sign in to upload your documents"
            returnPath="/tools/travel-claim"
            onClose={() => setIsOpen(false)}
            onSignedIn={() => setIsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
