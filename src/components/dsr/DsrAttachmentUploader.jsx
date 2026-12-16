import React, { useRef, useState } from 'react';
import { FileIcon, XIcon, AlertCircleIcon } from '../ui/icons';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import { compressImage, formatFileSize } from '../../utils/dsr';

/**
 * BefUI compliant attachment uploader for Daily Site Reports.
 * Supports image compression, multiple photo selection, PDF document uploads,
 * drag-and-drop, and inline captions.
 */
export function DsrAttachmentUploader({
  attachments = [],
  onChange,
  disabled = false,
  userName = 'You',
  maxFiles = 10, // the server keeps at most 10 files on one report
}) {
  const photoInputRef = useRef(null);
  const pdfInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleFiles = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage('');

    if (attachments.length + fileList.length > maxFiles) {
      setErrorMessage(`You can upload a maximum of ${maxFiles} photos or documents per entry.`);
      return;
    }

    setProcessing(true);
    try {
      const newAttachments = [];
      for (const file of Array.from(fileList)) {
        // Enforce max raw file size (25MB)
        if (file.size > 25 * 1024 * 1024) {
          setErrorMessage(`"${file.name}" exceeds the 25MB limit.`);
          continue;
        }

        const processed = await compressImage(file, 1400, 0.82);
        const isImage = processed.type.startsWith('image/');
        const isPdf = processed.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

        const newAtt = {
          id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          name: processed.name,
          url: processed.url,
          type: processed.type,
          size: processed.size,
          caption: '',
          uploadedAt: new Date().toISOString(),
          uploadedBy: userName,
          isImage,
          isPdf,
        };
        newAttachments.push(newAtt);
      }

      if (newAttachments.length > 0) {
        onChange([...attachments, ...newAttachments]);
      }
    } catch (err) {
      console.error('Failed to process uploaded files:', err);
      setErrorMessage('Could not process selected files. Please try again.');
    } finally {
      setProcessing(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
      if (pdfInputRef.current) pdfInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || processing) return;
    if (e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!disabled && !processing) setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const removeAttachment = (id) => {
    onChange(attachments.filter((a) => a.id !== id));
  };

  const updateCaption = (id, newCaption) => {
    onChange(
      attachments.map((a) => (a.id === id ? { ...a, caption: newCaption } : a))
    );
  };

  // one pair of buttons, used in the empty box and under the files
  const addButtons = (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size="xs" onClick={() => photoInputRef.current?.click()} disabled={disabled || processing || attachments.length >= maxFiles}>
        + Photos
      </Button>
      <Button type="button" variant="outline" size="xs" onClick={() => pdfInputRef.current?.click()} disabled={disabled || processing || attachments.length >= maxFiles}>
        + PDF
      </Button>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Hidden file inputs with multiple support */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        disabled={disabled || processing}
        className="sr-only"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        disabled={disabled || processing}
        className="sr-only"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,.doc,.docx,.txt"
        multiple
        disabled={disabled || processing}
        className="sr-only"
        onChange={(e) => handleFiles(e.target.files)}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">Photos & documents</span>
        <span className="text-[11px] text-muted-foreground">
          {attachments.length}/{maxFiles}
        </span>
      </div>

      {/* Upload Box Container with Inline Attached Items */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={`relative border border-dashed rounded-xl p-3.5 sm:p-4 transition-all duration-150 ${
          isDragging
            ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
            : 'border-border bg-card'
        }`}
      >
        {processing ? (
          <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
            <Spinner size="md" />
            <span className="text-xs font-medium text-foreground">
              Optimizing and processing files...
            </span>
          </div>
        ) : attachments.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 py-3 text-center">
            <p className="text-[11px] text-muted-foreground">Drop files here, or</p>
            {addButtons}
          </div>
        ) : (
          <div className="w-full space-y-3">
            {/* a tidy grid of square thumbnails: 3 a row on a phone, 4 on larger screens */}
            <div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-4">
              {attachments.map((att, idx) => {
                const isImg = att.type?.startsWith('image/') || att.isImage;
                const isPdf = att.isPdf || att.type === 'application/pdf' || att.name?.toLowerCase().endsWith('.pdf');

                return (
                  <div key={att.id || idx} className="flex min-w-0 flex-col gap-1">
                    <div className="relative aspect-square overflow-hidden rounded-lg border border-border bg-muted">
                      <button
                        type="button"
                        onClick={() => att.url && window.open(att.url, '_blank')}
                        className="grid size-full cursor-pointer place-items-center"
                        title={att.name}
                      >
                        {isImg && att.url ? (
                          <img src={att.url} alt={att.caption || att.name} className="size-full object-cover" />
                        ) : (
                          <span className={`flex flex-col items-center gap-0.5 ${isPdf ? 'text-rose-500' : 'text-muted-foreground'}`}>
                            <FileIcon className="size-6" />
                            <span className="text-[9px] font-bold uppercase">{isPdf ? 'PDF' : att.name?.split('.').pop() || 'File'}</span>
                          </span>
                        )}
                      </button>
                      {!disabled && (
                        <button
                          type="button"
                          onClick={() => removeAttachment(att.id)}
                          className="absolute right-1 top-1 grid size-6 cursor-pointer place-items-center rounded-full bg-black/60 text-white hover:bg-destructive"
                          aria-label="Remove attachment"
                        >
                          <XIcon className="size-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={disabled}
                      value={att.caption || ''}
                      onChange={(e) => updateCaption(att.id, e.target.value)}
                      placeholder="Caption"
                      className="h-7 w-full min-w-0 rounded-md border border-border bg-background px-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring"
                    />
                  </div>
                );
              })}
            </div>

            {attachments.length < maxFiles && <div className="flex justify-center border-t border-border/60 pt-2.5">{addButtons}</div>}
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="flex items-center gap-1.5 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg p-2.5">
          <AlertCircleIcon className="size-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}

export default DsrAttachmentUploader;
