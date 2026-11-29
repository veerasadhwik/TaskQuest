import { useRef, useState, type ChangeEvent } from 'react';
import { AlertTriangle, Download, Loader2, Shield, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { accountDataService } from '../../services/accountDataService';
import { getDetectedTimezone } from '../../services/authService';

function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function DataPrivacyPanel() {
  const { user, profile, stats, isConfigured, signOut } = useAuth();
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleExport = async (format: 'json' | 'csv') => {
    if (!isConfigured || !user) {
      setErrorMsg('Sign in with a configured Supabase project to export your data.');
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const { json, csv } = await accountDataService.exportBackup(user.id, profile, stats);
      const dateTag = new Date().toISOString().slice(0, 10);
      if (format === 'json') {
        triggerFileDownload(json, `taskquest-backup-${dateTag}.json`, 'application/json');
        setStatusMsg('JSON backup downloaded.');
      } else {
        triggerFileDownload(csv, `taskquest-tasks-${dateTag}.csv`, 'text/csv;charset=utf-8');
        setStatusMsg('CSV task history downloaded.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export data.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !isConfigured) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const text = await file.text();
      const tz = profile?.timezone || getDetectedTimezone();
      const res = await accountDataService.restoreFromBackupJson(user.id, text, tz);
      setStatusMsg(
        `Restore complete: ${res.importedCount} tasks imported, ${res.skippedDuplicates} duplicates skipped.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || !isConfigured || deleteConfirmText !== 'DELETE') return;
    setErrorMsg(null);
    setDeleting(true);
    try {
      await accountDataService.deleteAccount(user.id);
      setDeleteModalOpen(false);
      await signOut();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Account deletion failed.');
      setDeleting(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Shield className="h-4 w-4 text-accent-green" aria-hidden="true" />
        <h2 className="text-base font-semibold">Data &amp; Privacy</h2>
      </div>

      <p className="text-xs leading-relaxed text-text-secondary">
        TaskQuest stores only what is needed to run your account: email, display preferences,
        tasks, schedules, completions, XP history, reminder settings, and private proof photos you
        submit. No third-party ad tracking or public social data is collected.
      </p>

      {statusMsg && (
        <div
          role="status"
          className="rounded-xl border border-accent-green/30 bg-accent-green-muted px-3.5 py-2.5 text-xs text-accent-green"
        >
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Export & Restore */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport('json')}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-border-subtle bg-bg-base px-4 text-xs font-semibold text-text-primary hover:border-accent-purple disabled:opacity-60"
        >
          <Download className="h-4 w-4 text-accent-purple" aria-hidden="true" />
          <span>Export Backup (JSON)</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport('csv')}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-border-subtle bg-bg-base px-4 text-xs font-semibold text-text-primary hover:border-accent-purple disabled:opacity-60"
        >
          <Download className="h-4 w-4 text-accent-green" aria-hidden="true" />
          <span>Export Tasks (CSV)</span>
        </button>

        <input
          ref={restoreInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Import backup JSON file"
          onChange={(e) => void handleRestoreFile(e)}
          className="hidden"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => restoreInputRef.current?.click()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-border-subtle bg-bg-base px-4 text-xs font-semibold text-text-primary hover:border-accent-purple disabled:opacity-60"
        >
          <Upload className="h-4 w-4 text-text-secondary" aria-hidden="true" />
          <span>Restore from Backup</span>
        </button>
      </div>

      {/* Account Deletion */}
      <div className="border-t border-border-subtle pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-red-300">Delete Account</p>
            <p className="text-xs text-text-muted">
              Permanently deletes your account, tasks, XP history, and private proof photos.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteModalOpen(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 text-xs font-semibold text-red-300 hover:bg-red-500/20"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete Account</span>
          </button>
        </div>
      </div>

      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-red-500/35 bg-bg-surface p-6">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
              <div>
                <h3 id="delete-account-title" className="text-base font-bold text-text-primary">
                  Confirm Account Deletion
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                  This permanently deletes your TaskQuest profile, tasks, schedules, completions,
                  XP history, push subscriptions, and private proof images. Encrypted infrastructure
                  backups expire automatically according to retention schedules.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="delete-confirm-input" className="mb-1.5 block text-xs font-medium">
                Type <strong>DELETE</strong> to confirm
              </label>
              <input
                id="delete-confirm-input"
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="min-h-[42px] w-full rounded-xl border border-border-subtle bg-bg-base px-3 text-sm text-text-primary focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
                className="min-h-[40px] rounded-xl border border-border-subtle px-4 text-xs font-medium text-text-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting || deleteConfirmText !== 'DELETE'}
                onClick={() => void handleDeleteAccount()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Permanently Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
