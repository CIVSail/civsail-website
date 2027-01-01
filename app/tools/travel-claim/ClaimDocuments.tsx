import { useState } from 'react';
import { Files } from 'lucide-react';
import { ClaimDocument } from './claim-documents';
import type { useClaimUploads } from './use-claim-uploads';
import { DropZone, InfoBox, RemoveButton, SectionCard } from './wizard-ui';

const ACCEPT = 'application/pdf,image/*';

function FileButton({
  text,
  label,
  multiple = false,
  onFiles,
}: {
  text: string;
  /** What screen readers say, when the text alone isn't clear */
  label?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}) {
  return (
    <label className="inline-flex shrink-0 cursor-pointer items-center justify-center px-3 py-1.5 text-sm font-medium text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-50 focus-within:ring-2 focus-within:ring-blue-500">
      {text}
      <input
        type="file"
        aria-label={label}
        accept={ACCEPT}
        multiple={multiple}
        className="sr-only"
        // Lets a removed file be chosen again
        onClick={(e) => {
          e.currentTarget.value = '';
        }}
        onChange={(e) => onFiles(Array.from(e.target.files ?? []))}
      />
    </label>
  );
}

/** Lists the files that go in the claim's PDF after the forms, and lets missing ones be added */
export function ClaimDocuments({
  documents,
  uploads: { attachFiles, attachExtraFiles, detachFile },
}: {
  documents: ClaimDocument[];
  uploads: ReturnType<typeof useClaimUploads>;
}) {
  const [error, setError] = useState<string | null>(null);

  const add = async (adding: Promise<unknown>) => {
    setError(null);
    try {
      await adding;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'This file could not be added. Try another one.');
    }
  };

  return (
    <SectionCard
      title="Documents for your PDF"
      icon={<Files className="w-5 h-5 text-violet-600" />}
    >
      <p className="text-sm text-gray-600">
        These go in your PDF after the forms, in this order. If the same file is listed twice, it
        only goes in once. Files you add here stay on your device unless you finalize your claim,
        which saves them to your account in the PDF. They aren&apos;t saved with your draft, so add
        them again if you leave or reload this page.
      </p>
      {documents.some(({ uploadedName, file }) => uploadedName && !file) && (
        <div className="mt-4">
          <InfoBox type="warning">
            Some files you uploaded earlier are no longer here. Choose them again to put them in
            your PDF.
          </InfoBox>
        </div>
      )}

      <ul className="mt-4 divide-y divide-gray-100">
        {documents.map(({ slot, label, uploadedName, file }) => {
          const name = file?.name ?? uploadedName;
          return (
            <li key={slot} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{label}</p>
                <p className={`text-sm break-words ${file ? 'text-gray-600' : 'text-amber-700'}`}>
                  {file ? name : name ? `${name}: choose it again` : 'Not added'}
                </p>
              </div>
              {file ? (
                <RemoveButton
                  label={`Leave ${file.name} out of the PDF`}
                  onClick={() => detachFile(slot)}
                />
              ) : (
                <FileButton
                  text="Choose file"
                  label={`Choose file for ${label.toLowerCase()}${name ? ` ${name}` : ''}`}
                  onFiles={([chosen]) => chosen && add(attachFiles({ [slot]: chosen }))}
                />
              )}
            </li>
          );
        })}
      </ul>

      <DropZone
        accept={ACCEPT}
        multiple
        onFiles={(files) => add(attachExtraFiles(files))}
        className="mt-2 flex flex-wrap items-center justify-between gap-3 border border-dashed border-gray-300 rounded-xl p-4"
      >
        <p className="text-sm text-gray-600">
          Add anything else, such as a receipt that couldn&apos;t be read. Choose or drop files here.
        </p>
        <FileButton text="Add files" multiple onFiles={(files) => add(attachExtraFiles(files))} />
      </DropZone>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </SectionCard>
  );
}
