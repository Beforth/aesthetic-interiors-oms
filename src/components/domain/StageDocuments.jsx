import React, { useState } from 'react';
import { Dropzone } from '../ui/befui-dropzone';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import IconButton from '../ui/IconButton';
import { FileTextIcon } from '../ui/icons';

/** What a stage may carry: drawings, photos, PDFs and office files (the backend checks the same list). */
export const STAGE_DOCUMENT_ACCEPT = 'image/*,.heic,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt';
export const STAGE_DOCUMENT_MAX_MB = 25;

/**
 * The drawings, photos and PDFs attached to a stage (phase), so whoever does the stage knows what is wanted.
 *
 * Two ways to use it:
 *  - saved stage: `documents` (from the server), `onUpload(files)` and `onRemove(document)` (both async, given only to
 *    people who may change the stage's documents);
 *  - stage not saved yet: `pending` (File[]) and `onPendingChange(files)`; the page uploads them after saving.
 */
export function StageDocuments({
  documents = [],
  onUpload,
  onRemove,
  pending,
  onPendingChange,
  emptyText = 'No documents for this stage yet.',
}) {
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const isPendingMode = Array.isArray(pending);
  const canEdit = Boolean(isPendingMode ? onPendingChange : onUpload);

  const upload = async () => {
    if (!picked.length || !onUpload) return;
    setBusy(true);
    try {
      await onUpload(picked);
      setPicked([]);
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    const document = removing;
    setRemoving(null);
    if (document && onRemove) await onRemove(document);
  };

  return (
    <div className="space-y-3">
      {documents.length > 0 ? (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {documents.map((doc) => (
            <li key={doc.id} className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2">
              <a
                href={doc.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md hover:text-primary"
              >
                {doc.isImage ? (
                  <img src={doc.url} alt="" className="size-10 shrink-0 rounded-md border border-border object-cover" />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-muted-foreground">
                    <FileTextIcon className="size-5" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-foreground">{doc.name}</span>
                  <span className="block text-[11px] text-muted-foreground">Open</span>
                </span>
              </a>
              {onRemove && (
                <IconButton
                  icon="trash"
                  size="sm"
                  ariaLabel={`Remove ${doc.name}`}
                  onClick={() => setRemoving(doc)}
                  className="hover:bg-destructive/10 hover:text-destructive"
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        !isPendingMode && <p className="text-xs text-muted-foreground">{emptyText}</p>
      )}

      {canEdit && (
        <Dropzone
          files={isPendingMode ? pending : picked}
          onFilesChange={isPendingMode ? onPendingChange : setPicked}
          accept={STAGE_DOCUMENT_ACCEPT}
          maxSizeMB={STAGE_DOCUMENT_MAX_MB}
          hint="Drop drawings, photos or PDFs here, or click to choose"
          className="[&>[role=button]]:py-4"
        />
      )}

      {!isPendingMode && onUpload && picked.length > 0 && (
        <div className="flex justify-end">
          <Button size="sm" leadingIcon="upload" loading={busy} disabled={busy} onClick={upload}>
            {busy ? 'Uploading…' : `Upload ${picked.length} ${picked.length === 1 ? 'file' : 'files'}`}
          </Button>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(removing)}
        title="Remove document"
        message={removing ? `Remove "${removing.name}" from this stage?` : ''}
        confirmText="Remove"
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

export default StageDocuments;
