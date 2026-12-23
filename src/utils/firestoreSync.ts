import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DATASET_SCHEMA_VERSION } from '../data/initialData';
import {
  Facility,
  GisDataset,
  InspectionImageItem,
  InspectionRecord,
  PowerLineRoute,
  Tower,
  TowerImage,
} from '../types/gis';
import { db, handleFirestoreError, OperationType } from './firebaseApp';
import { compressDataUrlForFirestore } from './image';

export const WORKSPACE_ID = 'ialy_500kv_shared';

export interface WorkspaceMeta {
  workspaceId: string;
  initialized: boolean;
  version: number;
  lastEditedByUid: string;
  lastEditedByName?: string;
  lastActionSummary?: string;
  serverUpdatedAt?: Timestamp | null;
}

export interface CloudExistingIds {
  workspaceExists: boolean;
  facilities: Set<string>;
  routes: Set<string>;
  towers: Set<string>;
  inspections: Set<string>;
  photos: Set<string>;
}

export interface CloudSyncSnapshot {
  meta: WorkspaceMeta | null;
  hasAnyData: boolean;
  dataset: GisDataset | null;
  existingIds: CloudExistingIds;
  counts: {
    facilities: number;
    routes: number;
    towers: number;
    inspections: number;
    photos: number;
  };
}

interface CloudFacilityDoc extends Facility {
  workspaceId: string;
  updatedByUid: string;
  updatedByName?: string;
}

interface CloudRouteDoc extends Omit<PowerLineRoute, 'images' | 'inspections'> {
  workspaceId: string;
  updatedByUid: string;
  updatedByName?: string;
}

interface CloudTowerDoc extends Omit<Tower, 'images' | 'inspections'> {
  workspaceId: string;
  updatedByUid: string;
  updatedByName?: string;
}

interface CloudInspectionDoc {
  workspaceId: string;
  id: string;
  targetKind: 'route' | 'tower';
  targetId: string;
  title?: string;
  date: string;
  inspector: string;
  content: string;
  description?: string;
  findings: string;
  recommendation: string;
  report?: InspectionRecord['report'];
  updatedByUid: string;
  updatedByName?: string;
}

interface CloudPhotoDoc {
  workspaceId: string;
  id: string;
  ownerKind: 'route' | 'tower' | 'inspection';
  ownerId: string;
  category: 'actual' | 'inspection';
  dataUrl: string;
  caption: string;
  capturedAt: string;
  fileName: string;
  updatedByUid: string;
  updatedByName?: string;
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `item-${Date.now()}`;
}

function getEditorName(user: User): string {
  const name = user.displayName?.trim() || user.email?.split('@')[0] || 'Thành viên';
  return name.slice(0, 120);
}

function truncateStr(val: string | undefined, maxLen: number): string {
  return (val ?? '').slice(0, maxLen);
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    if (Array.isArray(val)) {
      out[key] = val.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? stripUndefined(item as Record<string, unknown>)
          : item,
      );
    } else if (val && typeof val === 'object' && !(val instanceof Date)) {
      // Preserve Firestore FieldValue / Timestamp sentinels if ever present
      if ('_methodName' in val || 'seconds' in val) {
        out[key] = val;
      } else {
        out[key] = stripUndefined(val as Record<string, unknown>);
      }
    } else {
      out[key] = val;
    }
  }
  return out;
}

function extractInspectionImageItems(insp: InspectionRecord): InspectionImageItem[] {
  if (Array.isArray(insp.imageItems) && insp.imageItems.length > 0) {
    return insp.imageItems.map((item, idx) => ({
      id: sanitizeFirestoreId(item.id || `${insp.id}-img-${idx + 1}`),
      dataUrl: item.dataUrl,
      caption: item.caption || '',
      capturedAt: item.capturedAt || insp.date || '',
      fileName: item.fileName || `anh_kiem_tra_${idx + 1}.jpg`,
    }));
  }
  if (Array.isArray(insp.images) && insp.images.length > 0) {
    return insp.images.map((dataUrl, idx) => ({
      id: sanitizeFirestoreId(`${insp.id}-img-${idx + 1}`),
      dataUrl,
      caption: '',
      capturedAt: insp.date || '',
      fileName: `anh_kiem_tra_${idx + 1}.jpg`,
    }));
  }
  return [];
}

function toFacilityDoc(f: Facility, user: User): CloudFacilityDoc {
  return {
    workspaceId: WORKSPACE_ID,
    id: sanitizeFirestoreId(f.id),
    code: truncateStr(f.code, 64),
    name: truncateStr(f.name, 200),
    latitude: f.latitude,
    longitude: f.longitude,
    colorKey: f.colorKey,
    colorHex: truncateStr(f.colorHex, 16),
    description: truncateStr(f.description, 2000),
    managementUnit: truncateStr(f.managementUnit, 200),
    updatedAt: truncateStr(f.updatedAt, 64),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
  };
}

function toRouteDoc(r: PowerLineRoute, user: User): CloudRouteDoc {
  return {
    workspaceId: WORKSPACE_ID,
    id: sanitizeFirestoreId(r.id),
    code: truncateStr(r.code, 64),
    name: truncateStr(r.name, 200),
    colorHex: truncateStr(r.colorHex, 16),
    description: truncateStr(r.description, 3000),
    ...(typeof r.officialLengthKm === 'number' && !Number.isNaN(r.officialLengthKm)
      ? { officialLengthKm: r.officialLengthKm }
      : {}),
    ...(r.startPoint !== undefined ? { startPoint: truncateStr(r.startPoint, 200) } : {}),
    ...(r.endPoint !== undefined ? { endPoint: truncateStr(r.endPoint, 200) } : {}),
    managementUnit: truncateStr(r.managementUnit, 200),
    updatedAt: truncateStr(r.updatedAt, 64),
    status: r.status,
    technicalSpecs: r.technicalSpecs,
    operationalSpecs: r.operationalSpecs,
    defects: (r.defects ?? []).slice(0, 50),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
  };
}

function toTowerDoc(t: Tower, user: User): CloudTowerDoc {
  return {
    workspaceId: WORKSPACE_ID,
    id: sanitizeFirestoreId(t.id),
    code: truncateStr(t.code, 80),
    name: truncateStr(t.name, 200),
    routeId: sanitizeFirestoreId(t.routeId),
    order: t.order,
    latitude: t.latitude,
    longitude: t.longitude,
    managementUnit: truncateStr(t.managementUnit, 200),
    updatedAt: truncateStr(t.updatedAt, 64),
    status: t.status,
    technicalSpecs: t.technicalSpecs,
    operationalSpecs: t.operationalSpecs,
    defects: (t.defects ?? []).slice(0, 50),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
  };
}

function toInspectionDoc(
  insp: InspectionRecord,
  targetKind: 'route' | 'tower',
  targetId: string,
  user: User,
): CloudInspectionDoc {
  return {
    workspaceId: WORKSPACE_ID,
    id: sanitizeFirestoreId(insp.id),
    targetKind,
    targetId: sanitizeFirestoreId(targetId),
    ...(insp.title !== undefined ? { title: truncateStr(insp.title, 240) } : {}),
    date: truncateStr(insp.date, 64),
    inspector: truncateStr(insp.inspector, 300),
    content: truncateStr(insp.content, 4000),
    ...(insp.description !== undefined
      ? { description: truncateStr(insp.description, 4000) }
      : {}),
    findings: truncateStr(insp.findings, 4000),
    recommendation: truncateStr(insp.recommendation, 4000),
    ...(insp.report ? { report: insp.report } : {}),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
  };
}

async function toPhotoDoc(
  item: {
    id: string;
    ownerKind: 'route' | 'tower' | 'inspection';
    ownerId: string;
    category: 'actual' | 'inspection';
    dataUrl: string;
    caption: string;
    capturedAt: string;
    fileName: string;
  },
  user: User,
): Promise<CloudPhotoDoc> {
  const safeDataUrl = await compressDataUrlForFirestore(item.dataUrl);
  return {
    workspaceId: WORKSPACE_ID,
    id: sanitizeFirestoreId(item.id),
    ownerKind: item.ownerKind,
    ownerId: sanitizeFirestoreId(item.ownerId),
    category: item.category,
    dataUrl: safeDataUrl,
    caption: truncateStr(item.caption, 500),
    capturedAt: truncateStr(item.capturedAt, 64),
    fileName: truncateStr(item.fileName || 'anh.jpg', 240),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
  };
}

function stableEquals(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

interface NormalizedLocalMaps {
  facilities: Map<string, CloudFacilityDoc>;
  routes: Map<string, CloudRouteDoc>;
  towers: Map<string, CloudTowerDoc>;
  inspections: Map<string, CloudInspectionDoc>;
  photos: Map<
    string,
    {
      id: string;
      ownerKind: 'route' | 'tower' | 'inspection';
      ownerId: string;
      category: 'actual' | 'inspection';
      dataUrl: string;
      caption: string;
      capturedAt: string;
      fileName: string;
    }
  >;
}

function extractNormalizedMaps(dataset: GisDataset, user: User): NormalizedLocalMaps {
  const facilities = new Map<string, CloudFacilityDoc>();
  const routes = new Map<string, CloudRouteDoc>();
  const towers = new Map<string, CloudTowerDoc>();
  const inspections = new Map<string, CloudInspectionDoc>();
  const photos: NormalizedLocalMaps['photos'] = new Map();

  for (const f of dataset.facilities) {
    const docData = toFacilityDoc(f, user);
    facilities.set(docData.id, docData);
  }

  for (const r of dataset.routes) {
    const routeDoc = toRouteDoc(r, user);
    routes.set(routeDoc.id, routeDoc);

    for (const img of r.images ?? []) {
      const id = sanitizeFirestoreId(img.id);
      photos.set(id, {
        id,
        ownerKind: 'route',
        ownerId: routeDoc.id,
        category: img.category || 'actual',
        dataUrl: img.dataUrl,
        caption: img.caption || '',
        capturedAt: img.capturedAt || '',
        fileName: img.fileName || 'anh.jpg',
      });
    }

    for (const insp of r.inspections ?? []) {
      const inspDoc = toInspectionDoc(insp, 'route', routeDoc.id, user);
      inspections.set(inspDoc.id, inspDoc);
      for (const img of extractInspectionImageItems(insp)) {
        photos.set(img.id, {
          id: img.id,
          ownerKind: 'inspection',
          ownerId: inspDoc.id,
          category: 'inspection',
          dataUrl: img.dataUrl,
          caption: img.caption || '',
          capturedAt: img.capturedAt || insp.date || '',
          fileName: img.fileName || 'anh_kiem_tra.jpg',
        });
      }
    }
  }

  for (const t of dataset.towers) {
    const towerDoc = toTowerDoc(t, user);
    towers.set(towerDoc.id, towerDoc);

    for (const img of t.images ?? []) {
      const id = sanitizeFirestoreId(img.id);
      photos.set(id, {
        id,
        ownerKind: 'tower',
        ownerId: towerDoc.id,
        category: img.category || 'actual',
        dataUrl: img.dataUrl,
        caption: img.caption || '',
        capturedAt: img.capturedAt || '',
        fileName: img.fileName || 'anh.jpg',
      });
    }

    for (const insp of t.inspections ?? []) {
      const inspDoc = toInspectionDoc(insp, 'tower', towerDoc.id, user);
      inspections.set(inspDoc.id, inspDoc);
      for (const img of extractInspectionImageItems(insp)) {
        photos.set(img.id, {
          id: img.id,
          ownerKind: 'inspection',
          ownerId: inspDoc.id,
          category: 'inspection',
          dataUrl: img.dataUrl,
          caption: img.caption || '',
          capturedAt: img.capturedAt || insp.date || '',
          fileName: img.fileName || 'anh_kiem_tra.jpg',
        });
      }
    }
  }

  return { facilities, routes, towers, inspections, photos };
}

function comparableWithoutAuthor(obj: object): Record<string, unknown> {
  const { updatedByUid: _u, updatedByName: _n, ...rest } = obj as Record<string, unknown>;
  return rest;
}

async function upsertDoc(
  colName: string,
  id: string,
  payload: Record<string, unknown>,
  existsInCloud: boolean,
  existingSet: Set<string>,
): Promise<void> {
  const ref = doc(db, colName, id);
  const cleaned = stripUndefined(payload);
  try {
    if (existsInCloud) {
      if (colName === 'photos') {
        const {
          id: _i,
          workspaceId: _w,
          ownerKind: _ok,
          ownerId: _oi,
          ...photoUpdateFields
        } = cleaned;
        await updateDoc(ref, {
          ...photoUpdateFields,
          serverUpdatedAt: serverTimestamp(),
        });
      } else {
        const { id: _i, workspaceId: _w, ...entityUpdateFields } = cleaned;
        await updateDoc(ref, {
          ...entityUpdateFields,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        ...cleaned,
        createdAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
      existingSet.add(id);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      `${colName}/${id}`,
    );
  }
}

async function removeDoc(
  colName: string,
  id: string,
  existingSet: Set<string>,
): Promise<void> {
  try {
    await deleteDoc(doc(db, colName, id));
    existingSet.delete(id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${id}`);
  }
}

async function touchWorkspaceMeta(
  user: User,
  existingIds: CloudExistingIds,
  summary: string,
): Promise<void> {
  const ref = doc(db, 'workspace', WORKSPACE_ID);
  try {
    if (existingIds.workspaceExists) {
      await updateDoc(ref, {
        initialized: true,
        version: DATASET_SCHEMA_VERSION,
        lastEditedByUid: user.uid,
        lastEditedByName: getEditorName(user),
        lastActionSummary: truncateStr(summary, 240),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        workspaceId: WORKSPACE_ID,
        initialized: true,
        version: DATASET_SCHEMA_VERSION,
        lastEditedByUid: user.uid,
        lastEditedByName: getEditorName(user),
        lastActionSummary: truncateStr(summary, 240),
        createdAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
      existingIds.workspaceExists = true;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existingIds.workspaceExists ? OperationType.UPDATE : OperationType.CREATE,
      `workspace/${WORKSPACE_ID}`,
    );
  }
}

/**
 * Computes and writes ONLY the minimal delta between prev and next datasets.
 * Enables concurrent edits by multiple users across different devices without overwriting unrelated items.
 */
export async function syncDatasetDeltaToCloud(
  prev: GisDataset,
  next: GisDataset,
  user: User,
  existingIds: CloudExistingIds,
): Promise<number> {
  const prevMaps = extractNormalizedMaps(prev, user);
  const nextMaps = extractNormalizedMaps(next, user);

  const ops: Promise<void>[] = [];
  const summaryParts: string[] = [];

  // Facilities (upsert only)
  for (const [id, data] of nextMaps.facilities) {
    const old = prevMaps.facilities.get(id);
    if (!old || !stableEquals(comparableWithoutAuthor(old), comparableWithoutAuthor(data))) {
      ops.push(
        upsertDoc('facilities', id, data as unknown as Record<string, unknown>, existingIds.facilities.has(id), existingIds.facilities),
      );
      summaryParts.push(`công trình ${data.code}`);
    }
  }

  // Routes
  for (const [id, data] of nextMaps.routes) {
    const old = prevMaps.routes.get(id);
    if (!old || !stableEquals(comparableWithoutAuthor(old), comparableWithoutAuthor(data))) {
      ops.push(
        upsertDoc('routes', id, data as unknown as Record<string, unknown>, existingIds.routes.has(id), existingIds.routes),
      );
      summaryParts.push(`tuyến ${data.code}`);
    }
  }
  for (const id of prevMaps.routes.keys()) {
    if (!nextMaps.routes.has(id) && existingIds.routes.has(id)) {
      ops.push(removeDoc('routes', id, existingIds.routes));
      summaryParts.push(`xóa tuyến ${id}`);
    }
  }

  // Towers
  for (const [id, data] of nextMaps.towers) {
    const old = prevMaps.towers.get(id);
    if (!old || !stableEquals(comparableWithoutAuthor(old), comparableWithoutAuthor(data))) {
      ops.push(
        upsertDoc('towers', id, data as unknown as Record<string, unknown>, existingIds.towers.has(id), existingIds.towers),
      );
      summaryParts.push(`trụ ${data.code}`);
    }
  }
  for (const id of prevMaps.towers.keys()) {
    if (!nextMaps.towers.has(id) && existingIds.towers.has(id)) {
      ops.push(removeDoc('towers', id, existingIds.towers));
      summaryParts.push(`xóa trụ ${id}`);
    }
  }

  // Inspections
  for (const [id, data] of nextMaps.inspections) {
    const old = prevMaps.inspections.get(id);
    if (!old || !stableEquals(comparableWithoutAuthor(old), comparableWithoutAuthor(data))) {
      ops.push(
        upsertDoc('inspections', id, data as unknown as Record<string, unknown>, existingIds.inspections.has(id), existingIds.inspections),
      );
      summaryParts.push(`đợt kiểm tra`);
    }
  }
  for (const id of prevMaps.inspections.keys()) {
    if (!nextMaps.inspections.has(id) && existingIds.inspections.has(id)) {
      ops.push(removeDoc('inspections', id, existingIds.inspections));
      summaryParts.push(`xóa đợt kiểm tra`);
    }
  }

  // Photos
  for (const [id, item] of nextMaps.photos) {
    const old = prevMaps.photos.get(id);
    if (!old || !stableEquals(old, item)) {
      const prepared = await toPhotoDoc(item, user);
      ops.push(
        upsertDoc('photos', id, prepared as unknown as Record<string, unknown>, existingIds.photos.has(id), existingIds.photos),
      );
      summaryParts.push(`hình ảnh`);
    }
  }
  for (const id of prevMaps.photos.keys()) {
    if (!nextMaps.photos.has(id) && existingIds.photos.has(id)) {
      ops.push(removeDoc('photos', id, existingIds.photos));
      summaryParts.push(`xóa hình ảnh`);
    }
  }

  if (ops.length === 0) return 0;

  await Promise.all(ops);
  const summary = `Cập nhật ${Array.from(new Set(summaryParts)).slice(0, 3).join(', ')}`;
  await touchWorkspaceMeta(user, existingIds, summary);
  return ops.length;
}

/**
 * Explicit user-triggered push of a full local dataset into the shared Firestore workspace.
 * Never called silently on mount.
 */
export async function pushFullDatasetToCloud(
  dataset: GisDataset,
  user: User,
  existingIds: CloudExistingIds,
  onProgress?: (label: string) => void,
): Promise<number> {
  const maps = extractNormalizedMaps(dataset, user);
  let count = 0;

  onProgress?.('Đang đồng bộ công trình...');
  for (const [id, data] of maps.facilities) {
    await upsertDoc('facilities', id, data as unknown as Record<string, unknown>, existingIds.facilities.has(id), existingIds.facilities);
    count++;
  }

  onProgress?.('Đang đồng bộ tuyến đường dây...');
  for (const [id, data] of maps.routes) {
    await upsertDoc('routes', id, data as unknown as Record<string, unknown>, existingIds.routes.has(id), existingIds.routes);
    count++;
  }

  onProgress?.(`Đang đồng bộ ${maps.towers.size} hồ sơ trụ...`);
  const towerBatch = Array.from(maps.towers.entries());
  for (let i = 0; i < towerBatch.length; i += 6) {
    await Promise.all(
      towerBatch.slice(i, i + 6).map(([id, data]) =>
        upsertDoc('towers', id, data as unknown as Record<string, unknown>, existingIds.towers.has(id), existingIds.towers),
      ),
    );
    count += Math.min(6, towerBatch.length - i);
  }

  onProgress?.(`Đang đồng bộ ${maps.inspections.size} đợt kiểm tra...`);
  const inspBatch = Array.from(maps.inspections.entries());
  for (let i = 0; i < inspBatch.length; i += 6) {
    await Promise.all(
      inspBatch.slice(i, i + 6).map(([id, data]) =>
        upsertDoc('inspections', id, data as unknown as Record<string, unknown>, existingIds.inspections.has(id), existingIds.inspections),
      ),
    );
    count += Math.min(6, inspBatch.length - i);
  }

  if (maps.photos.size > 0) {
    onProgress?.(`Đang tải ${maps.photos.size} hình ảnh đính kèm...`);
    let donePhotos = 0;
    for (const [id, item] of maps.photos) {
      const prepared = await toPhotoDoc(item, user);
      await upsertDoc('photos', id, prepared as unknown as Record<string, unknown>, existingIds.photos.has(id), existingIds.photos);
      donePhotos++;
      count++;
      onProgress?.(`Đang tải hình ảnh (${donePhotos}/${maps.photos.size})...`);
    }
  }

  await touchWorkspaceMeta(
    user,
    existingIds,
    `Đồng bộ ${maps.routes.size} tuyến, ${maps.towers.size} trụ, ${maps.inspections.size} đợt kiểm tra`,
  );
  return count;
}

const ROUTE_ORDER = ['1L', '2L', '575'];

function assembleDataset(
  facilitiesDocs: CloudFacilityDoc[],
  routesDocs: CloudRouteDoc[],
  towersDocs: CloudTowerDoc[],
  inspectionsDocs: CloudInspectionDoc[],
  photosDocs: CloudPhotoDoc[],
  meta: WorkspaceMeta | null,
): GisDataset {
  const routePhotos = new Map<string, TowerImage[]>();
  const towerPhotos = new Map<string, TowerImage[]>();
  const inspPhotos = new Map<string, InspectionImageItem[]>();

  const sortedPhotos = [...photosDocs].sort((a, b) =>
    (a.capturedAt || '').localeCompare(b.capturedAt || '') || a.id.localeCompare(b.id),
  );

  for (const p of sortedPhotos) {
    if (p.ownerKind === 'route') {
      const list = routePhotos.get(p.ownerId) ?? [];
      list.push({
        id: p.id,
        category: p.category,
        dataUrl: p.dataUrl,
        caption: p.caption,
        capturedAt: p.capturedAt,
        fileName: p.fileName,
      });
      routePhotos.set(p.ownerId, list);
    } else if (p.ownerKind === 'tower') {
      const list = towerPhotos.get(p.ownerId) ?? [];
      list.push({
        id: p.id,
        category: p.category,
        dataUrl: p.dataUrl,
        caption: p.caption,
        capturedAt: p.capturedAt,
        fileName: p.fileName,
      });
      towerPhotos.set(p.ownerId, list);
    } else if (p.ownerKind === 'inspection') {
      const list = inspPhotos.get(p.ownerId) ?? [];
      list.push({
        id: p.id,
        dataUrl: p.dataUrl,
        caption: p.caption,
        capturedAt: p.capturedAt,
        fileName: p.fileName,
      });
      inspPhotos.set(p.ownerId, list);
    }
  }

  const routeInsps = new Map<string, InspectionRecord[]>();
  const towerInsps = new Map<string, InspectionRecord[]>();

  const sortedInsps = [...inspectionsDocs].sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id),
  );

  for (const insp of sortedInsps) {
    const items = inspPhotos.get(insp.id) ?? [];
    const record: InspectionRecord = {
      id: insp.id,
      ...(insp.title !== undefined ? { title: insp.title } : {}),
      date: insp.date,
      inspector: insp.inspector,
      content: insp.content,
      ...(insp.description !== undefined ? { description: insp.description } : {}),
      findings: insp.findings,
      recommendation: insp.recommendation,
      images: items.map((i) => i.dataUrl),
      imageItems: items,
      ...(insp.report ? { report: insp.report } : {}),
    };
    if (insp.targetKind === 'route') {
      const list = routeInsps.get(insp.targetId) ?? [];
      list.push(record);
      routeInsps.set(insp.targetId, list);
    } else {
      const list = towerInsps.get(insp.targetId) ?? [];
      list.push(record);
      towerInsps.set(insp.targetId, list);
    }
  }

  const facilities: Facility[] = [...facilitiesDocs]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((f) => ({
      id: f.id,
      code: f.code,
      name: f.name,
      latitude: f.latitude,
      longitude: f.longitude,
      colorKey: f.colorKey,
      colorHex: f.colorHex,
      description: f.description,
      managementUnit: f.managementUnit,
      updatedAt: f.updatedAt,
    }));

  const routes: PowerLineRoute[] = [...routesDocs]
    .sort((a, b) => {
      const ai = ROUTE_ORDER.indexOf(a.id);
      const bi = ROUTE_ORDER.indexOf(b.id);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.code.localeCompare(b.code);
    })
    .map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      colorHex: r.colorHex,
      description: r.description,
      ...(typeof r.officialLengthKm === 'number' ? { officialLengthKm: r.officialLengthKm } : {}),
      ...(r.startPoint !== undefined ? { startPoint: r.startPoint } : {}),
      ...(r.endPoint !== undefined ? { endPoint: r.endPoint } : {}),
      managementUnit: r.managementUnit,
      updatedAt: r.updatedAt,
      status: r.status,
      technicalSpecs: r.technicalSpecs,
      operationalSpecs: r.operationalSpecs,
      defects: r.defects ?? [],
      images: routePhotos.get(r.id) ?? [],
      inspections: routeInsps.get(r.id) ?? [],
    }));

  const towers: Tower[] = [...towersDocs]
    .sort((a, b) => a.routeId.localeCompare(b.routeId) || a.order - b.order || a.code.localeCompare(b.code))
    .map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      routeId: t.routeId,
      order: t.order,
      latitude: t.latitude,
      longitude: t.longitude,
      managementUnit: t.managementUnit,
      updatedAt: t.updatedAt,
      status: t.status,
      technicalSpecs: t.technicalSpecs,
      operationalSpecs: t.operationalSpecs,
      defects: t.defects ?? [],
      images: towerPhotos.get(t.id) ?? [],
      inspections: towerInsps.get(t.id) ?? [],
    }));

  const lastSavedAt =
    meta?.serverUpdatedAt && typeof meta.serverUpdatedAt.toDate === 'function'
      ? meta.serverUpdatedAt.toDate().toISOString()
      : new Date().toISOString();

  return {
    version: DATASET_SCHEMA_VERSION,
    lastSavedAt,
    facilities,
    routes,
    towers,
  };
}

/**
 * Subscribes to all shared workspace collections in real time via Firestore onSnapshot.
 * Never writes back inside onSnapshot callbacks.
 */
export function subscribeToSharedWorkspace(
  onSnapshotUpdate: (snapshot: CloudSyncSnapshot) => void,
  onError: (errMessage: string) => void,
): () => void {
  let meta: WorkspaceMeta | null = null;
  let workspaceExists = false;
  let facilities: CloudFacilityDoc[] = [];
  let routes: CloudRouteDoc[] = [];
  let towers: CloudTowerDoc[] = [];
  let inspections: CloudInspectionDoc[] = [];
  let photos: CloudPhotoDoc[] = [];

  const ready = {
    meta: false,
    facilities: false,
    routes: false,
    towers: false,
    inspections: false,
    photos: false,
  };

  let emitTimer: number | null = null;

  const scheduleEmit = () => {
    if (
      !ready.meta ||
      !ready.facilities ||
      !ready.routes ||
      !ready.towers ||
      !ready.inspections ||
      !ready.photos
    ) {
      return;
    }
    if (emitTimer !== null) {
      window.clearTimeout(emitTimer);
    }
    emitTimer = window.setTimeout(() => {
      emitTimer = null;
      const existingIds: CloudExistingIds = {
        workspaceExists,
        facilities: new Set(facilities.map((d) => d.id)),
        routes: new Set(routes.map((d) => d.id)),
        towers: new Set(towers.map((d) => d.id)),
        inspections: new Set(inspections.map((d) => d.id)),
        photos: new Set(photos.map((d) => d.id)),
      };
      const hasAnyData = routes.length > 0 || towers.length > 0 || facilities.length > 0;
      const dataset = hasAnyData
        ? assembleDataset(facilities, routes, towers, inspections, photos, meta)
        : null;

      onSnapshotUpdate({
        meta,
        hasAnyData,
        dataset,
        existingIds,
        counts: {
          facilities: facilities.length,
          routes: routes.length,
          towers: towers.length,
          inspections: inspections.length,
          photos: photos.length,
        },
      });
    }, 60);
  };

  const reportError = (error: unknown, path: string, op: OperationType) => {
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (rawMsg.toLowerCase().includes('quota exceeded')) {
      onError('Đã đạt giới hạn sử dụng miễn phí trong ngày của cơ sở dữ liệu. Giới hạn sẽ đặt lại vào ngày mai.');
      return;
    }
    onError('Không thể kết nối đồng bộ thời gian thực. Vui lòng kiểm tra tài khoản đăng nhập hoặc thử lại.');
    try {
      handleFirestoreError(error, op, path);
    } catch {
      // Already logged structured error info
    }
  };

  const unsubMeta = onSnapshot(
    doc(db, 'workspace', WORKSPACE_ID),
    (snap) => {
      workspaceExists = snap.exists();
      meta = snap.exists() ? (snap.data() as WorkspaceMeta) : null;
      ready.meta = true;
      scheduleEmit();
    },
    (err) => reportError(err, `workspace/${WORKSPACE_ID}`, OperationType.GET),
  );

  const unsubFacilities = onSnapshot(
    query(collection(db, 'facilities'), where('workspaceId', '==', WORKSPACE_ID), limit(50)),
    (snap) => {
      facilities = snap.docs.map((d) => d.data() as CloudFacilityDoc);
      ready.facilities = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'facilities', OperationType.LIST),
  );

  const unsubRoutes = onSnapshot(
    query(collection(db, 'routes'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
    (snap) => {
      routes = snap.docs.map((d) => d.data() as CloudRouteDoc);
      ready.routes = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'routes', OperationType.LIST),
  );

  const unsubTowers = onSnapshot(
    query(collection(db, 'towers'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    (snap) => {
      towers = snap.docs.map((d) => d.data() as CloudTowerDoc);
      ready.towers = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'towers', OperationType.LIST),
  );

  const unsubInspections = onSnapshot(
    query(collection(db, 'inspections'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    (snap) => {
      inspections = snap.docs.map((d) => d.data() as CloudInspectionDoc);
      ready.inspections = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'inspections', OperationType.LIST),
  );

  const unsubPhotos = onSnapshot(
    query(collection(db, 'photos'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    (snap) => {
      photos = snap.docs.map((d) => d.data() as CloudPhotoDoc);
      ready.photos = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'photos', OperationType.LIST),
  );

  return () => {
    if (emitTimer !== null) {
      window.clearTimeout(emitTimer);
    }
    unsubMeta();
    unsubFacilities();
    unsubRoutes();
    unsubTowers();
    unsubInspections();
    unsubPhotos();
  };
}
