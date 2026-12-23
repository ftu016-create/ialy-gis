import { GisDataset } from '../types/gis';
import { validateBackupDataset } from './storage';

export const DRIVE_FOLDER_NAME = 'IALY_500kV_GIS';
export const DRIVE_DATA_FILENAME = 'ialy_500kv_gis_data.json';

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

export interface DriveFileInfo {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export interface DriveFolderStatus {
  folderId: string | null;
  folderUrl: string | null;
  file: DriveFileInfo | null;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      detail = errJson?.error?.message ?? '';
    } catch {
      detail = res.statusText;
    }
    if (res.status === 401) {
      throw new DriveApiError(
        'Phiên đăng nhập Google Drive đã hết hạn. Vui lòng đăng nhập lại.',
        401,
      );
    }
    throw new DriveApiError(
      detail || `Lỗi kết nối Google Drive (HTTP ${res.status}).`,
      res.status,
    );
  }
  return res;
}

export async function findAppFolder(token: string): Promise<{ id: string; webViewLink?: string } | null> {
  const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQuery(
    DRIVE_FOLDER_NAME,
  )}' and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q,
  )}&fields=files(id,name,webViewLink)&pageSize=10&orderBy=modifiedTime desc`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: { id: string; webViewLink?: string }[] };
  return data.files?.[0] ?? null;
}

export async function findOrCreateAppFolder(
  token: string,
): Promise<{ id: string; webViewLink?: string }> {
  const existing = await findAppFolder(token);
  if (existing) return existing;

  const res = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
  );
  return (await res.json()) as { id: string; webViewLink?: string };
}

export async function findDataFileInFolder(
  token: string,
  folderId: string | null,
): Promise<DriveFileInfo | null> {
  const qParts = [
    `name = '${escapeDriveQuery(DRIVE_DATA_FILENAME)}'`,
    'trashed = false',
  ];
  if (folderId) {
    qParts.push(`'${escapeDriveQuery(folderId)}' in parents`);
  }
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    qParts.join(' and '),
  )}&fields=files(id,name,modifiedTime,size,webViewLink)&pageSize=5&orderBy=modifiedTime desc`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: DriveFileInfo[] };
  return data.files?.[0] ?? null;
}

export async function getDriveSyncStatus(token: string): Promise<DriveFolderStatus> {
  const folder = await findAppFolder(token);
  const file = folder
    ? await findDataFileInFolder(token, folder.id)
    : await findDataFileInFolder(token, null);

  return {
    folderId: folder?.id ?? null,
    folderUrl:
      folder?.webViewLink ??
      (folder?.id ? `https://drive.google.com/drive/folders/${folder.id}` : null),
    file,
  };
}

export async function uploadDatasetToDrive(
  token: string,
  dataset: GisDataset,
  options: { existingFileId?: string | null; folderId?: string | null } = {},
): Promise<{ file: DriveFileInfo; folderId: string; folderUrl: string }> {
  const folder = options.folderId
    ? { id: options.folderId, webViewLink: `https://drive.google.com/drive/folders/${options.folderId}` }
    : await findOrCreateAppFolder(token);

  const payload: GisDataset = {
    ...dataset,
    lastSavedAt: new Date().toISOString(),
  };

  const boundary = `-------ialy_gis_sync_${Date.now()}`;
  const isUpdate = Boolean(options.existingFileId);

  const metadata = isUpdate
    ? {
        name: DRIVE_DATA_FILENAME,
        mimeType: 'application/json',
      }
    : {
        name: DRIVE_DATA_FILENAME,
        mimeType: 'application/json',
        parents: [folder.id],
      };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const url = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        options.existingFileId as string,
      )}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink';

  const res = await driveFetch(url, token, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  const file = (await res.json()) as DriveFileInfo;
  return {
    file,
    folderId: folder.id,
    folderUrl:
      folder.webViewLink ?? `https://drive.google.com/drive/folders/${folder.id}`,
  };
}

export async function downloadDatasetFromDrive(
  token: string,
  fileId: string,
): Promise<GisDataset> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveFetch(url, token);
  const json = (await res.json()) as unknown;
  if (!validateBackupDataset(json)) {
    throw new DriveApiError(
      'File dữ liệu trên Google Drive không đúng định dạng hồ sơ GIS của ứng dụng.',
      422,
    );
  }
  return json;
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' },
  );
}
