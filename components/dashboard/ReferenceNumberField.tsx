/**
 * @file ReferenceNumberField.tsx
 * @description Shows the MMC reference number in Personal Info and lets the
 *              user add or correct it.
 *
 * @purpose Users who said "Not yet" during setup were promised they could add
 *          their MMC later, and a mistyped number is the most common reason an
 *          NMC lookup fails. Both need a place to fix the number.
 */
'use client';

import { useState } from 'react';
import { normalizeRefNumber, refNumberError } from '@/lib/utils/mmc';

interface ReferenceNumberFieldProps {
  value: string | null;
  /** Receives the cleaned-up 7-digit number. Resolves to false if saving failed. */
  onSave: (refNumber: string) => Promise<boolean>;
}

export default function ReferenceNumberField({
  value,
  onSave,
}: ReferenceNumberFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const error = refNumberError(draft);

  async function handleSave() {
    setTouched(true);
    if (error) return;
    setSaving(true);
    const ok = await onSave(normalizeRefNumber(draft));
    setSaving(false);
    if (ok) setEditing(false);
  }

  if (!editing) {
    return (
      <div className="p-4 bg-gray-50 rounded-lg flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-gray-900">Reference Number</p>
          <p className="text-sm text-gray-600 mt-1">{value || 'Not set'}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDraft(value ?? '');
            setTouched(false);
            setEditing(true);
          }}
          className="text-sm text-blue-600 hover:text-blue-800 font-medium"
        >
          {value ? 'Edit' : 'Add'}
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 bg-gray-50 rounded-lg">
      <label
        htmlFor="profile_ref_number"
        className="block font-medium text-gray-900 mb-2"
      >
        Reference Number
      </label>
      <div className="flex gap-2">
        <input
          id="profile_ref_number"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="e.g., 1234567"
          aria-invalid={touched && !!error}
          aria-describedby="profile_ref_number_help"
          className={`flex-1 min-w-0 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 ${
            touched && error ? 'border-red-400' : 'border-gray-300'
          }`}
          autoFocus
        />
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="px-3 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
        >
          Cancel
        </button>
      </div>
      <p id="profile_ref_number_help" className="text-xs mt-1">
        {touched && error ? (
          <span className="text-red-600">{error}</span>
        ) : (
          <span className="text-gray-500">
            The 7-digit number on your MMC. Saving it lets you start NMC
            verification from the Credentials tab.
          </span>
        )}
      </p>
    </div>
  );
}
