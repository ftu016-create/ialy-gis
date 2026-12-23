import { User } from 'firebase/auth';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebaseApp';
import { compressDataUrlForFirestore } from './image';

export const WORKSPACE_STORAGE_ROOT = 'workspaces/ialy_500kv_shared/photos';
export const MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB before client optimization

export type StorageHealthStatus = 'unknown' | 'active' | 'fallback';

let currentStorageHealth: StorageHealthStatus = 'unknown';

export function getStorageHealthStatus(): StorageHealthStatus {
  return currentStorageHealth;
}

export function validateImageFileBeforeRead(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return `Tệp "${file.name}" không phải định dạng hình ảnh hợp lệ.`;
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return `Ảnh "${file.name}" vượt quá giới hạn 10 MB.`;
  }
  return null;
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Storage upload timeout'));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export interface UploadedPhotoAsset {
  url: string;
  storagePath?: string;
  storedInStorage: boolean;
}

/**
 * Uploads an image (Data URL or existing Storage URL) to Firebase Storage.
 * If already an https:// URL, skips re-uploading and preserves storagePath.
 * If Firebase Storage is not activated/configured in Console yet, transparently falls back
 * to compressed JPEG (< 680 KB) stored in Firestore photos so uploads never break.
 */
export async function uploadPhotoAsset(
  photoId: string,
  ownerKind: 'route' | 'tower' | 'inspection',
  ownerId: string,
  sourceUrl: string,
  existingStoragePath: string | undefined,
  user: User,
): Promise<UploadedPhotoAsset> {
  if (/^https?:\/\//i.test(sourceUrl)) {
    currentStorageHealth = 'active';
    return {
      url: sourceUrl,
      storagePath: existingStoragePath,
      storedInStorage: Boolean(existingStoragePath),
    };
  }

  // Always compress first so files are lightweight (fast mobile loading & <= 5 MB Storage rule limit)
  const compressedDataUrl = await compressDataUrlForFirestore(sourceUrl, 680000);
  const blob = dataUrlToBlob(compressedDataUrl);
  if (!blob) {
    return { url: compressedDataUrl, storedInStorage: false };
  }

  // If Storage previously failed/unavailable in this session, skip slow retry timeout
  if (currentStorageHealth === 'fallback') {
    return { url: compressedDataUrl, storedInStorage: false };
  }

  const safeKind = ownerKind;
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safePhoto = photoId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const objectPath = `${WORKSPACE_STORAGE_ROOT}/${safeKind}/${safeOwner}/${safePhoto}.jpg`;

  try {
    const storageRef = ref(storage, objectPath);
    await withTimeout(
      uploadBytes(storageRef, blob, {
        contentType: blob.type || 'image/jpeg',
        customMetadata: {
          uploadedByUid: user.uid,
          ownerKind: safeKind,
          ownerId: safeOwner,
        },
      }),
      8000,
    );
    const downloadUrl = await withTimeout(getDownloadURL(storageRef), 6000);
    currentStorageHealth = 'active';
    return {
      url: downloadUrl,
      storagePath: objectPath,
      storedInStorage: true,
    };
  } catch (err) {
    console.warn(
      'Firebase Storage chưa kích hoạt hoặc bị chặn CORS; tự động dùng chế độ lưu ảnh nén đồng bộ:',
      err instanceof Error ? err.message : String(err),
    );
    currentStorageHealth = 'fallback';
    return {
      url: compressedDataUrl,
      storedInStorage: false,
    };
  }
}

export function resetStorageHealthFlag(): void {
  currentStorageHealth = 'unknown';
}

export async function deletePhotoAssetFromStorage(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore object-not-found or uninitialized bucket cleanup errors
  }
}
