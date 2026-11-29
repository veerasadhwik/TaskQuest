import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { proofService } from '../../services/proofService';
import type { TaskOccurrenceWithTask } from '../../types/domain';
import { validateProofFile } from '../../utils/proofValidation';

interface PhotoProofDialogProps {
  occurrence: TaskOccurrenceWithTask | null;
  onClose: () => void;
  onCompleted: (queuedOffline: boolean) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PhotoProofDialog({
  occurrence,
  onClose,
  onCompleted,
}: PhotoProofDialogProps) {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!occurrence) return null;

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setQueuedNotice(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validation = await validateProofFile(file);
    if (!validation.valid) {
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setError(validation.error ?? 'Invalid image file.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const resetSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setError(null);
  };

  const handleSubmit = async () => {
    if (!selectedFile || !user) return;
    setError(null);
    setSubmitting(true);

    try {
      const outcome = await proofService.submitProof(
        user.id,
        occurrence.id,
        selectedFile,
        isOnline
      );

      if (outcome.queuedOffline) {
        setQueuedNotice(
          'Saved locally — waiting to sync. Your task will complete and award XP once the photo uploads online.'
        );
        await onCompleted(true);
      } else {
        await onCompleted(false);
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Upload failed. Your task was not marked completed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-proof-title"
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border-subtle bg-bg-surface p-5 sm:rounded-2xl sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-accent-purple" aria-hidden="true" />
            <h2 id="photo-proof-title" className="text-lg font-bold">
              Photo Proof Required
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo proof dialog"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-elevated"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm font-medium text-text-primary">{occurrence.task.title}</p>
        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
          Photos are stored privately to your account as personal evidence (JPEG, PNG, or WebP, max
          10 MB). They are not automatically verified by AI.
        </p>

        {!isOnline && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              You are offline. Your photo will be queued locally as{' '}
              <strong>Waiting to sync</strong> and uploaded when connectivity returns.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {queuedNotice && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-xl border border-accent-purple/35 bg-accent-purple/10 p-3 text-xs text-text-primary"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-purple" aria-hidden="true" />
            <div>
              <p>{queuedNotice}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-2 font-semibold text-accent-purple underline"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Hidden file inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          aria-label="Capture photo with camera"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Select photo from gallery"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />

        {!selectedFile ? (
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-bg-base p-4 text-sm font-medium text-text-primary transition-colors hover:border-accent-purple"
            >
              <Camera className="h-6 w-6 text-accent-purple" aria-hidden="true" />
              <span>Take Photo</span>
            </button>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-bg-base p-4 text-sm font-medium text-text-primary transition-colors hover:border-accent-purple"
            >
              <ImageIcon className="h-6 w-6 text-accent-green" aria-hidden="true" />
              <span>Choose Photo</span>
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {previewUrl && (
              <div className="overflow-hidden rounded-2xl border border-border-subtle bg-bg-base">
                <img
                  src={previewUrl}
                  alt="Selected task proof preview"
                  className="max-h-64 w-full object-contain"
                />
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span className="truncate">{selectedFile.name}</span>
              <span className="shrink-0 tabular-nums">{formatBytes(selectedFile.size)}</span>
            </div>

            {!queuedNotice && (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={resetSelection}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-subtle px-3.5 text-sm font-medium text-text-secondary hover:text-text-primary disabled:opacity-60"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Retake</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmit()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-accent-green px-4 text-sm font-semibold text-bg-base hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {submitting
                      ? 'Uploading...'
                      : isOnline
                        ? 'Submit & Complete'
                        : 'Queue Photo Offline'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
