import { getSupabaseClient } from '../lib/supabaseClient';
import { offlineProofStore } from '../lib/offlineDb';
import {
  buildSafeProofStoragePath,
  validateProofFile,
  type AllowedProofMimeType,
} from '../utils/proofValidation';
import { taskService } from './taskService';

export const PHOTO_PROOFS_BUCKET = 'photo-proofs';

export interface PhotoProofRecord {
  id: string;
  user_id: string;
  occurrence_id: string;
  storage_path: string;
  file_type: string;
  file_size: number;
  upload_status: 'pending' | 'uploaded' | 'failed';
  uploaded_at: string | null;
  created_at: string;
}

export interface SubmitProofOutcome {
  queuedOffline: boolean;
  proof?: PhotoProofRecord;
}

async function uploadBlobAndComplete(
  userId: string,
  occurrenceId: string,
  blob: Blob,
  mimeType: AllowedProofMimeType
): Promise<PhotoProofRecord> {
  const supabase = getSupabaseClient();
  const storagePath = buildSafeProofStoragePath(userId, occurrenceId, mimeType);

  const { error: uploadError } = await supabase.storage
    .from(PHOTO_PROOFS_BUCKET)
    .upload(storagePath, blob, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Upload failed: ${uploadError.message}`);
  }

  const { data: confirmedProof, error: confirmError } = await supabase.rpc(
    'confirm_photo_proof_upload',
    {
      p_occurrence_id: occurrenceId,
      p_storage_path: storagePath,
      p_file_type: mimeType,
      p_file_size: blob.size,
    }
  );

  if (confirmError || !confirmedProof) {
    // Clean up orphaned storage object if confirmation fails
    await supabase.storage.from(PHOTO_PROOFS_BUCKET).remove([storagePath]);
    throw new Error(confirmError?.message || 'Could not confirm proof upload.');
  }

  const proof = confirmedProof as PhotoProofRecord;
  await taskService.completeOccurrence(occurrenceId, proof.id);
  return proof;
}

export const proofService = {
  async submitProof(
    userId: string,
    occurrenceId: string,
    file: File,
    isOnline: boolean
  ): Promise<SubmitProofOutcome> {
    const validation = await validateProofFile(file);
    if (!validation.valid || !validation.mimeType) {
      throw new Error(validation.error || 'Invalid image file.');
    }

    if (!isOnline) {
      await offlineProofStore.enqueue({
        id: crypto.randomUUID(),
        userId,
        occurrenceId,
        fileBlob: file,
        fileType: validation.mimeType,
        fileSize: file.size,
        status: 'waiting_to_sync',
        createdAt: new Date().toISOString(),
      });
      return { queuedOffline: true };
    }

    try {
      const proof = await uploadBlobAndComplete(
        userId,
        occurrenceId,
        file,
        validation.mimeType
      );
      return { queuedOffline: false, proof };
    } catch (err) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await offlineProofStore.enqueue({
          id: crypto.randomUUID(),
          userId,
          occurrenceId,
          fileBlob: file,
          fileType: validation.mimeType,
          fileSize: file.size,
          status: 'waiting_to_sync',
          createdAt: new Date().toISOString(),
        });
        return { queuedOffline: true };
      }
      throw err;
    }
  },

  async retryPendingUploads(userId: string): Promise<number> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;

    const pending = await offlineProofStore.listForUser(userId);
    let syncedCount = 0;

    for (const item of pending) {
      if (item.userId !== userId) continue;
      try {
        await offlineProofStore.updateStatus(item.id, 'uploading');
        await uploadBlobAndComplete(
          userId,
          item.occurrenceId,
          item.fileBlob,
          item.fileType
        );
        await offlineProofStore.remove(item.id);
        syncedCount += 1;
      } catch (err) {
        await offlineProofStore.updateStatus(
          item.id,
          'failed',
          err instanceof Error ? err.message : 'Upload failed'
        );
      }
    }

    return syncedCount;
  },

  async getProofForOccurrence(
    userId: string,
    occurrenceId: string
  ): Promise<PhotoProofRecord | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('photo_proofs')
      .select('*')
      .eq('user_id', userId)
      .eq('occurrence_id', occurrenceId)
      .eq('upload_status', 'uploaded')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data as PhotoProofRecord | null;
  },

  async getSignedProofUrl(storagePath: string): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(PHOTO_PROOFS_BUCKET)
      .createSignedUrl(storagePath, 300);

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || 'Unable to generate private photo link.');
    }
    return data.signedUrl;
  },

  async deleteProof(proofId: string, storagePath: string): Promise<void> {
    const supabase = getSupabaseClient();
    await supabase.storage.from(PHOTO_PROOFS_BUCKET).remove([storagePath]);
    const { error } = await supabase.rpc('delete_photo_proof', { p_proof_id: proofId });
    if (error) throw error;
  },
};
