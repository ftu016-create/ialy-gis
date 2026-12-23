import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ALERT_CONFIG_DOC_ID,
  createDefaultAlertRuleConfig,
} from '../data/defaultAlertRules';
import { DATASET_SCHEMA_VERSION } from '../data/initialData';
import {
  AlertHandlingHistoryItem,
  AlertHandlingState,
  AlertHandlingStatus,
  AlertRuleConfig,
  AppUserProfile,
  AuditLogEntry,
  Facility,
  GisDataset,
  InspectionImageItem,
  InspectionRecord,
  PowerLineRoute,
  Tower,
  TowerImage,
  UserAccessStatus,
  UserInvite,
  UserRole,
} from '../types/gis';
import { db, handleFirestoreError, OperationType } from './firebaseApp';
import {
  deletePhotoAssetFromStorage,
  uploadPhotoAsset,
} from './firebaseStorage';

export const WORKSPACE_ID = 'ialy_500kv_shared';
export const ROOT_ADMIN_EMAIL = 'f.tu016@gmail.com';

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
  photoStoragePaths: Map<string, string>;
}

export interface CloudCounts {
  facilities: number;
  routes: number;
  towers: number;
  inspections: number;
  photos: number;
}

export interface CloudSyncSnapshot {
  meta: WorkspaceMeta | null;
  hasAnyData: boolean;
  dataset: GisDataset | null;
  existingIds: CloudExistingIds;
  counts: CloudCounts;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

interface CloudFacilityDoc extends Facility {
  workspaceId: string;
  createdByUid?: string;
  createdByName?: string;
  updatedByUid: string;
  updatedByName?: string;
  revision?: number;
  createdAt?: Timestamp | null;
  serverUpdatedAt?: Timestamp | null;
}

interface CloudRouteDoc extends Omit<PowerLineRoute, 'images' | 'inspections'> {
  workspaceId: string;
  createdByUid?: string;
  createdByName?: string;
  updatedByUid: string;
  updatedByName?: string;
  revision?: number;
  createdAt?: Timestamp | null;
  serverUpdatedAt?: Timestamp | null;
}

interface CloudTowerDoc extends Omit<Tower, 'images' | 'inspections'> {
  workspaceId: string;
  createdByUid?: string;
  createdByName?: string;
  updatedByUid: string;
  updatedByName?: string;
  revision?: number;
  createdAt?: Timestamp | null;
  serverUpdatedAt?: Timestamp | null;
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
  createdByUid?: string;
  createdByName?: string;
  updatedByUid: string;
  updatedByName?: string;
  revision?: number;
  createdAt?: Timestamp | null;
  serverUpdatedAt?: Timestamp | null;
}

interface CloudPhotoDoc {
  workspaceId: string;
  id: string;
  ownerKind: 'route' | 'tower' | 'inspection';
  ownerId: string;
  category: 'actual' | 'inspection';
  dataUrl: string;
  storagePath?: string;
  caption: string;
  capturedAt: string;
  fileName: string;
  updatedByUid: string;
  updatedByName?: string;
  createdAt?: Timestamp | null;
  serverUpdatedAt?: Timestamp | null;
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `item-${Date.now()}`;
}

export function normalizeEmailKey(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim());
}

function getEditorName(user: User): string {
  const name = user.displayName?.trim() || user.email?.split('@')[0] || 'Thành viên';
  return name.slice(0, 120);
}

function truncateStr(val: string | undefined, maxLen: number): string {
  return (val ?? '').slice(0, maxLen);
}

function tsToIso(ts: unknown): string | undefined {
  if (ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  return undefined;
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

// ---- RBAC User Profile Bootstrap & Subscription ----

function mapUserDoc(data: Record<string, unknown>): AppUserProfile {
  return {
    uid: String(data.uid ?? ''),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    role: (data.role as UserRole) || 'viewer',
    status: (data.status as UserAccessStatus) || 'pending',
    note: typeof data.note === 'string' ? data.note : undefined,
    approvedByUid: typeof data.approvedByUid === 'string' ? data.approvedByUid : undefined,
    approvedByName: typeof data.approvedByName === 'string' ? data.approvedByName : undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
    lastLoginAt: tsToIso(data.lastLoginAt),
  };
}

/**
 * Ensures the signed-in verified Google user has a `/users/{uid}` RBAC document
 * strictly matching `firestore.rules`, and listens in real time for Admin role/status updates.
 */
export function ensureUserProfileAndSubscribe(
  user: User,
  onProfile: (profile: AppUserProfile) => void,
  onError: (message: string) => void,
): () => void {
  let unsubSnapshot: (() => void) | null = null;
  let cancelled = false;

  const emailLower = normalizeEmailKey(user.email || '');
  const userRef = doc(db, 'users', user.uid);

  const bootstrap = async () => {
    try {
      const existingSnap = await getDoc(userRef);
      if (cancelled) return;

      if (!existingSnap.exists()) {
        let initialRole: UserRole = 'viewer';
        let initialStatus: UserAccessStatus = 'pending';

        if (emailLower === ROOT_ADMIN_EMAIL) {
          initialRole = 'admin';
          initialStatus = 'active';
        } else if (isValidEmailAddress(emailLower)) {
          try {
            const inviteSnap = await getDoc(doc(db, 'invites', emailLower));
            if (inviteSnap.exists()) {
              const inviteRole = inviteSnap.data()?.role as UserRole | undefined;
              if (inviteRole === 'admin' || inviteRole === 'editor' || inviteRole === 'viewer') {
                initialRole = inviteRole;
                initialStatus = 'active';
              }
            }
          } catch {
            // No invite found or unreadable -> falls back cleanly to pending viewer
          }
        }

        await setDoc(userRef, {
          uid: user.uid,
          email: emailLower,
          displayName: getEditorName(user),
          role: initialRole,
          status: initialStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });
      } else {
        const data = existingSnap.data();
        const isRoot = emailLower === ROOT_ADMIN_EMAIL;
        if (isRoot && (data.role !== 'admin' || data.status !== 'active')) {
          await updateDoc(userRef, {
            role: 'admin',
            status: 'active',
            displayName: getEditorName(user),
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          });
        } else {
          await updateDoc(userRef, {
            displayName: getEditorName(user),
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          });
        }
      }

      if (cancelled) return;

      unsubSnapshot = onSnapshot(
        userRef,
        (snap) => {
          if (snap.exists()) {
            onProfile(mapUserDoc(snap.data() as Record<string, unknown>));
          }
        },
        (err) => {
          onError('Không thể tải thông tin phân quyền tài khoản.');
          try {
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          } catch {
            // logged
          }
        },
      );
    } catch (err) {
      if (cancelled) return;
      onError('Không thể khởi tạo hồ sơ truy cập tài khoản. Vui lòng thử đăng nhập lại.');
      try {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      } catch {
        // logged
      }
    }
  };

  void bootstrap();

  return () => {
    cancelled = true;
    if (unsubSnapshot) unsubSnapshot();
  };
}

// ---- Admin Subscriptions & Actions ----

export function subscribeToAdminUsersAndInvites(
  onUsers: (users: AppUserProfile[]) => void,
  onInvites: (invites: UserInvite[]) => void,
  onError: (message: string) => void,
): () => void {
  const unsubUsers = onSnapshot(
    query(collection(db, 'users'), limit(200)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapUserDoc(d.data() as Record<string, unknown>))
        .sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        });
      onUsers(list);
    },
    (err) => {
      onError('Không thể tải danh sách tài khoản.');
      try {
        handleFirestoreError(err, OperationType.LIST, 'users');
      } catch {
        // logged
      }
    },
  );

  const unsubInvites = onSnapshot(
    query(collection(db, 'invites'), limit(200)),
    (snap) => {
      const list: UserInvite[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            email: String(raw.email ?? d.id),
            role: (raw.role as UserRole) || 'editor',
            note: typeof raw.note === 'string' ? raw.note : undefined,
            invitedByUid: String(raw.invitedByUid ?? ''),
            invitedByName: String(raw.invitedByName ?? ''),
            createdAt: tsToIso(raw.createdAt),
          };
        })
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onInvites(list);
    },
    (err) => {
      onError('Không thể tải danh sách email được cấp quyền.');
      try {
        handleFirestoreError(err, OperationType.LIST, 'invites');
      } catch {
        // logged
      }
    },
  );

  return () => {
    unsubUsers();
    unsubInvites();
  };
}

export function subscribeToPendingUsersCount(
  onCount: (count: number) => void,
): () => void {
  return onSnapshot(
    query(collection(db, 'users'), where('status', '==', 'pending'), limit(50)),
    (snap) => {
      onCount(snap.size);
    },
    () => {
      // Non-fatal: badge simply stays hidden if offline or unavailable
    },
  );
}

export function subscribeToAuditLogs(
  onLogs: (logs: AuditLogEntry[]) => void,
  onError: (message: string) => void,
): () => void {
  let activeUnsub: (() => void) | null = null;
  let cancelled = false;

  activeUnsub = onSnapshot(
    query(
      collection(db, 'audit_logs'),
      where('workspaceId', '==', WORKSPACE_ID),
      orderBy('createdAt', 'desc'),
      limit(150),
    ),
    (snap) => {
      const logs: AuditLogEntry[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: String(raw.id ?? d.id),
          actorUid: String(raw.actorUid ?? ''),
          actorName: String(raw.actorName ?? ''),
          action: raw.action as AuditLogEntry['action'],
          targetType: raw.targetType as AuditLogEntry['targetType'],
          targetId: String(raw.targetId ?? ''),
          targetLabel: String(raw.targetLabel ?? ''),
          summary: String(raw.summary ?? ''),
          createdAt: tsToIso(raw.createdAt),
        };
      });
      onLogs(logs);
    },
    (err) => {
      console.warn('Audit log ordered query fallback:', err);
      if (cancelled) return;
      activeUnsub?.();
      activeUnsub = onSnapshot(
        query(
          collection(db, 'audit_logs'),
          where('workspaceId', '==', WORKSPACE_ID),
          limit(150),
        ),
        (snap) => {
          const logs: AuditLogEntry[] = snap.docs
            .map((d) => {
              const raw = d.data();
              return {
                id: String(raw.id ?? d.id),
                actorUid: String(raw.actorUid ?? ''),
                actorName: String(raw.actorName ?? ''),
                action: raw.action as AuditLogEntry['action'],
                targetType: raw.targetType as AuditLogEntry['targetType'],
                targetId: String(raw.targetId ?? ''),
                targetLabel: String(raw.targetLabel ?? ''),
                summary: String(raw.summary ?? ''),
                createdAt: tsToIso(raw.createdAt),
              };
            })
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          onLogs(logs);
        },
        (fallbackErr) => {
          onError('Không thể tải nhật ký hoạt động.');
          try {
            handleFirestoreError(fallbackErr, OperationType.LIST, 'audit_logs');
          } catch {
            // logged
          }
        },
      );
    },
  );

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export async function writeAuditLog(
  user: User,
  entry: Omit<AuditLogEntry, 'id' | 'actorUid' | 'actorName' | 'createdAt'>,
): Promise<void> {
  const id = sanitizeFirestoreId(
    `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  );
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      workspaceId: WORKSPACE_ID,
      id,
      actorUid: user.uid,
      actorName: getEditorName(user),
      action: entry.action,
      targetType: entry.targetType,
      targetId: sanitizeFirestoreId(entry.targetId),
      targetLabel: truncateStr(entry.targetLabel, 240),
      summary: truncateStr(entry.summary, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Ghi nhật ký hoạt động không thành công:', err);
  }
}

export async function inviteUserByEmail(
  adminUser: User,
  rawEmail: string,
  role: UserRole,
  note?: string,
): Promise<void> {
  const emailKey = normalizeEmailKey(rawEmail);
  if (!isValidEmailAddress(emailKey)) {
    throw new Error('Địa chỉ email không hợp lệ.');
  }
  const ref = doc(db, 'invites', emailKey);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        role,
        ...(note !== undefined ? { note: truncateStr(note, 300) } : {}),
        invitedByUid: adminUser.uid,
        invitedByName: getEditorName(adminUser),
      });
    } else {
      await setDoc(ref, {
        email: emailKey,
        role,
        ...(note !== undefined ? { note: truncateStr(note, 300) } : {}),
        invitedByUid: adminUser.uid,
        invitedByName: getEditorName(adminUser),
        createdAt: serverTimestamp(),
      });
    }
    try {
      const existingUsers = await getDocs(
        query(collection(db, 'users'), where('email', '==', emailKey), limit(5)),
      );
      for (const userDoc of existingUsers.docs) {
        const uData = userDoc.data();
        if (normalizeEmailKey(String(uData.email ?? '')) !== ROOT_ADMIN_EMAIL) {
          await updateDoc(userDoc.ref, {
            role,
            status: 'active',
            ...(note !== undefined ? { note: truncateStr(note, 300) } : {}),
            approvedByUid: adminUser.uid,
            approvedByName: getEditorName(adminUser),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Best-effort sync for existing pending users; invite document is still active
    }
    await writeAuditLog(adminUser, {
      action: 'role_change',
      targetType: 'user',
      targetId: sanitizeFirestoreId(emailKey),
      targetLabel: emailKey,
      summary: `Cấp quyền (${role}) cho email ${emailKey}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invites/${emailKey}`);
  }
}

export async function removeUserInvite(
  adminUser: User,
  emailKey: string,
): Promise<void> {
  const cleanKey = normalizeEmailKey(emailKey);
  try {
    await deleteDoc(doc(db, 'invites', cleanKey));
    await writeAuditLog(adminUser, {
      action: 'delete',
      targetType: 'user',
      targetId: sanitizeFirestoreId(cleanKey),
      targetLabel: cleanKey,
      summary: `Thu hồi lời mời cấp quyền của ${cleanKey}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invites/${cleanKey}`);
  }
}

export async function updateUserAccountAccess(
  adminUser: User,
  targetUser: AppUserProfile,
  nextRole: UserRole,
  nextStatus: UserAccessStatus,
  note?: string,
): Promise<void> {
  if (normalizeEmailKey(targetUser.email) === ROOT_ADMIN_EMAIL) {
    throw new Error('Không thể hạ quyền hoặc khóa tài khoản Quản trị viên gốc.');
  }
  const ref = doc(db, 'users', targetUser.uid);
  try {
    await updateDoc(ref, {
      role: nextRole,
      status: nextStatus,
      ...(note !== undefined ? { note: truncateStr(note, 300) } : {}),
      approvedByUid: adminUser.uid,
      approvedByName: getEditorName(adminUser),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(adminUser, {
      action: 'role_change',
      targetType: 'user',
      targetId: targetUser.uid,
      targetLabel: targetUser.email || targetUser.displayName,
      summary: `Cập nhật quyền tài khoản ${targetUser.email}: vai trò ${nextRole}, trạng thái ${nextStatus}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

// ---- Operational Data Normalization & Mapping ----

function extractInspectionImageItems(insp: InspectionRecord): InspectionImageItem[] {
  if (Array.isArray(insp.imageItems) && insp.imageItems.length > 0) {
    return insp.imageItems.map((item, idx) => ({
      id: sanitizeFirestoreId(item.id || `${insp.id}-img-${idx + 1}`),
      dataUrl: item.dataUrl,
      storagePath: item.storagePath,
      caption: item.caption || '',
      capturedAt: item.capturedAt || insp.date || '',
      fileName: item.fileName || `anh_kiem_tra_${idx + 1}.jpg`,
      uploadedByUid: item.uploadedByUid,
      uploadedByName: item.uploadedByName,
      createdAtServer: item.createdAtServer,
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
    createdByUid: user.uid,
    createdByName: getEditorName(user),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
    revision: 1,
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
    createdByUid: r.createdByUid ?? user.uid,
    createdByName: r.createdByName ?? getEditorName(user),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
    revision: r.revision ?? 1,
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
    createdByUid: t.createdByUid ?? user.uid,
    createdByName: t.createdByName ?? getEditorName(user),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
    revision: t.revision ?? 1,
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
    createdByUid: insp.createdByUid ?? user.uid,
    createdByName: insp.createdByName ?? getEditorName(user),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
    revision: insp.revision ?? 1,
  };
}

interface PendingPhotoInput {
  id: string;
  ownerKind: 'route' | 'tower' | 'inspection';
  ownerId: string;
  category: 'actual' | 'inspection';
  dataUrl: string;
  storagePath?: string;
  caption: string;
  capturedAt: string;
  fileName: string;
}

async function toPhotoDoc(
  item: PendingPhotoInput,
  user: User,
): Promise<CloudPhotoDoc> {
  const uploaded = await uploadPhotoAsset(
    item.id,
    item.ownerKind,
    item.ownerId,
    item.dataUrl,
    item.storagePath,
    user,
  );
  return {
    workspaceId: WORKSPACE_ID,
    id: sanitizeFirestoreId(item.id),
    ownerKind: item.ownerKind,
    ownerId: sanitizeFirestoreId(item.ownerId),
    category: item.category,
    dataUrl: uploaded.url,
    ...(uploaded.storagePath ? { storagePath: truncateStr(uploaded.storagePath, 500) } : {}),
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
  photos: Map<string, PendingPhotoInput>;
}

function extractNormalizedMaps(dataset: GisDataset, user: User): NormalizedLocalMaps {
  const facilities = new Map<string, CloudFacilityDoc>();
  const routes = new Map<string, CloudRouteDoc>();
  const towers = new Map<string, CloudTowerDoc>();
  const inspections = new Map<string, CloudInspectionDoc>();
  const photos = new Map<string, PendingPhotoInput>();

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
        storagePath: img.storagePath,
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
          storagePath: img.storagePath,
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
        storagePath: img.storagePath,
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
          storagePath: img.storagePath,
          caption: img.caption || '',
          capturedAt: img.capturedAt || insp.date || '',
          fileName: img.fileName || 'anh_kiem_tra.jpg',
        });
      }
    }
  }

  return { facilities, routes, towers, inspections, photos };
}

function comparableWithoutMeta(obj: object): Record<string, unknown> {
  const {
    updatedByUid: _u,
    updatedByName: _n,
    createdByUid: _cu,
    createdByName: _cn,
    revision: _rev,
    createdAt: _ca,
    serverUpdatedAt: _su,
    ...rest
  } = obj as Record<string, unknown>;
  return rest;
}

async function upsertDoc(
  colName: string,
  id: string,
  payload: Record<string, unknown>,
  existsInCloud: boolean,
  existingSet: Set<string>,
  prevRevision = 1,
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
          category: _cat,
          createdAt: _ca,
          ...photoUpdateFields
        } = cleaned;
        await updateDoc(ref, {
          ...photoUpdateFields,
          serverUpdatedAt: serverTimestamp(),
        });
      } else {
        const {
          id: _i,
          workspaceId: _w,
          createdByUid: _cu,
          createdByName: _cn,
          createdAt: _ca,
          ...entityUpdateFields
        } = cleaned;
        const nextRevision = Math.max(1, prevRevision) + 1;
        await updateDoc(ref, {
          ...entityUpdateFields,
          revision: nextRevision,
          serverUpdatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        ...cleaned,
        ...(colName !== 'photos' ? { revision: 1 } : {}),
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
  photoStoragePaths?: Map<string, string>,
): Promise<void> {
  try {
    await deleteDoc(doc(db, colName, id));
    existingSet.delete(id);
    if (colName === 'photos' && photoStoragePaths) {
      const sp = photoStoragePaths.get(id);
      if (sp) {
        await deletePhotoAssetFromStorage(sp);
        photoStoragePaths.delete(id);
      }
    }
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
  const auditItems: Omit<AuditLogEntry, 'id' | 'actorUid' | 'actorName' | 'createdAt'>[] = [];
  const summaryParts: string[] = [];

  for (const [id, data] of nextMaps.facilities) {
    const old = prevMaps.facilities.get(id);
    if (!old || !stableEquals(comparableWithoutMeta(old), comparableWithoutMeta(data))) {
      const exists = existingIds.facilities.has(id);
      ops.push(
        upsertDoc(
          'facilities',
          id,
          data as unknown as Record<string, unknown>,
          exists,
          existingIds.facilities,
          old?.revision ?? 1,
        ),
      );
      summaryParts.push(`công trình ${data.code}`);
      auditItems.push({
        action: exists ? 'update' : 'create',
        targetType: 'facility',
        targetId: id,
        targetLabel: data.name,
        summary: `${exists ? 'Cập nhật' : 'Thêm'} công trình ${data.code}`,
      });
    }
  }

  for (const [id, data] of nextMaps.routes) {
    const old = prevMaps.routes.get(id);
    if (!old || !stableEquals(comparableWithoutMeta(old), comparableWithoutMeta(data))) {
      const exists = existingIds.routes.has(id);
      ops.push(
        upsertDoc(
          'routes',
          id,
          data as unknown as Record<string, unknown>,
          exists,
          existingIds.routes,
          old?.revision ?? 1,
        ),
      );
      summaryParts.push(`tuyến ${data.code}`);
      auditItems.push({
        action: exists ? 'update' : 'create',
        targetType: 'route',
        targetId: id,
        targetLabel: data.name,
        summary: `${exists ? 'Cập nhật' : 'Thêm'} tuyến ${data.code}`,
      });
    }
  }
  for (const [id, oldRoute] of prevMaps.routes) {
    if (!nextMaps.routes.has(id) && existingIds.routes.has(id)) {
      ops.push(removeDoc('routes', id, existingIds.routes));
      summaryParts.push(`xóa tuyến ${id}`);
      auditItems.push({
        action: 'delete',
        targetType: 'route',
        targetId: id,
        targetLabel: oldRoute.name,
        summary: `Xóa tuyến ${oldRoute.code}`,
      });
    }
  }

  for (const [id, data] of nextMaps.towers) {
    const old = prevMaps.towers.get(id);
    if (!old || !stableEquals(comparableWithoutMeta(old), comparableWithoutMeta(data))) {
      const exists = existingIds.towers.has(id);
      ops.push(
        upsertDoc(
          'towers',
          id,
          data as unknown as Record<string, unknown>,
          exists,
          existingIds.towers,
          old?.revision ?? 1,
        ),
      );
      summaryParts.push(`trụ ${data.code}`);
      auditItems.push({
        action: exists ? 'update' : 'create',
        targetType: 'tower',
        targetId: id,
        targetLabel: data.code,
        summary: `${exists ? 'Cập nhật' : 'Thêm'} hồ sơ trụ ${data.code}`,
      });
    }
  }
  for (const [id, oldTower] of prevMaps.towers) {
    if (!nextMaps.towers.has(id) && existingIds.towers.has(id)) {
      ops.push(removeDoc('towers', id, existingIds.towers));
      summaryParts.push(`xóa trụ ${id}`);
      auditItems.push({
        action: 'delete',
        targetType: 'tower',
        targetId: id,
        targetLabel: oldTower.code,
        summary: `Xóa hồ sơ trụ ${oldTower.code}`,
      });
    }
  }

  for (const [id, data] of nextMaps.inspections) {
    const old = prevMaps.inspections.get(id);
    if (!old || !stableEquals(comparableWithoutMeta(old), comparableWithoutMeta(data))) {
      const exists = existingIds.inspections.has(id);
      ops.push(
        upsertDoc(
          'inspections',
          id,
          data as unknown as Record<string, unknown>,
          exists,
          existingIds.inspections,
          old?.revision ?? 1,
        ),
      );
      summaryParts.push('đợt kiểm tra');
      auditItems.push({
        action: exists ? 'update' : 'create',
        targetType: 'inspection',
        targetId: id,
        targetLabel: data.title || `Phiếu kiểm tra ${data.date}`,
        summary: `${exists ? 'Cập nhật' : 'Tạo mới'} đợt kiểm tra (${data.targetId})`,
      });
    }
  }
  for (const [id, oldInsp] of prevMaps.inspections) {
    if (!nextMaps.inspections.has(id) && existingIds.inspections.has(id)) {
      ops.push(removeDoc('inspections', id, existingIds.inspections));
      summaryParts.push('xóa đợt kiểm tra');
      auditItems.push({
        action: 'delete',
        targetType: 'inspection',
        targetId: id,
        targetLabel: oldInsp.title || oldInsp.date,
        summary: `Xóa đợt kiểm tra ${oldInsp.title || oldInsp.date}`,
      });
    }
  }

  for (const [id, item] of nextMaps.photos) {
    const old = prevMaps.photos.get(id);
    if (!old || !stableEquals(old, item)) {
      const exists = existingIds.photos.has(id);
      const prepared = await toPhotoDoc(item, user);
      if (prepared.storagePath) {
        existingIds.photoStoragePaths.set(id, prepared.storagePath);
      }
      ops.push(
        upsertDoc(
          'photos',
          id,
          prepared as unknown as Record<string, unknown>,
          exists,
          existingIds.photos,
        ),
      );
      summaryParts.push('hình ảnh');
      auditItems.push({
        action: 'upload',
        targetType: 'photo',
        targetId: id,
        targetLabel: item.caption || item.fileName,
        summary: `${exists ? 'Cập nhật' : 'Tải lên'} ảnh ${item.fileName}`,
      });
    }
  }
  for (const id of prevMaps.photos.keys()) {
    if (!nextMaps.photos.has(id) && existingIds.photos.has(id)) {
      ops.push(removeDoc('photos', id, existingIds.photos, existingIds.photoStoragePaths));
      summaryParts.push('xóa hình ảnh');
    }
  }

  if (ops.length === 0) return 0;

  await Promise.all(ops);
  const summary = `Cập nhật ${Array.from(new Set(summaryParts)).slice(0, 3).join(', ')}`;
  await touchWorkspaceMeta(user, existingIds, summary);

  // Best-effort immutable audit entries (capped per batch to stay lean)
  for (const item of auditItems.slice(0, 6)) {
    await writeAuditLog(user, item);
  }
  return ops.length;
}

/**
 * Idempotent push / migration of a full local dataset into the shared Firestore workspace.
 * Preserves existing doc IDs so re-running never creates duplicate records.
 */
export async function pushFullDatasetToCloud(
  dataset: GisDataset,
  user: User,
  existingIds: CloudExistingIds,
  onProgress?: (label: string) => void,
): Promise<CloudCounts> {
  const maps = extractNormalizedMaps(dataset, user);

  onProgress?.('Đang đồng bộ công trình...');
  for (const [id, data] of maps.facilities) {
    await upsertDoc(
      'facilities',
      id,
      data as unknown as Record<string, unknown>,
      existingIds.facilities.has(id),
      existingIds.facilities,
      data.revision ?? 1,
    );
  }

  onProgress?.('Đang đồng bộ tuyến đường dây...');
  for (const [id, data] of maps.routes) {
    await upsertDoc(
      'routes',
      id,
      data as unknown as Record<string, unknown>,
      existingIds.routes.has(id),
      existingIds.routes,
      data.revision ?? 1,
    );
  }

  onProgress?.(`Đang đồng bộ ${maps.towers.size} hồ sơ trụ...`);
  const towerBatch = Array.from(maps.towers.entries());
  for (let i = 0; i < towerBatch.length; i += 6) {
    await Promise.all(
      towerBatch.slice(i, i + 6).map(([id, data]) =>
        upsertDoc(
          'towers',
          id,
          data as unknown as Record<string, unknown>,
          existingIds.towers.has(id),
          existingIds.towers,
          data.revision ?? 1,
        ),
      ),
    );
  }

  onProgress?.(`Đang đồng bộ ${maps.inspections.size} đợt kiểm tra...`);
  const inspBatch = Array.from(maps.inspections.entries());
  for (let i = 0; i < inspBatch.length; i += 6) {
    await Promise.all(
      inspBatch.slice(i, i + 6).map(([id, data]) =>
        upsertDoc(
          'inspections',
          id,
          data as unknown as Record<string, unknown>,
          existingIds.inspections.has(id),
          existingIds.inspections,
          data.revision ?? 1,
        ),
      ),
    );
  }

  if (maps.photos.size > 0) {
    onProgress?.(`Đang tải ${maps.photos.size} hình ảnh đính kèm...`);
    let donePhotos = 0;
    for (const [id, item] of maps.photos) {
      const prepared = await toPhotoDoc(item, user);
      if (prepared.storagePath) {
        existingIds.photoStoragePaths.set(id, prepared.storagePath);
      }
      await upsertDoc(
        'photos',
        id,
        prepared as unknown as Record<string, unknown>,
        existingIds.photos.has(id),
        existingIds.photos,
      );
      donePhotos++;
      onProgress?.(`Đang tải hình ảnh (${donePhotos}/${maps.photos.size})...`);
    }
  }

  await touchWorkspaceMeta(
    user,
    existingIds,
    `Đồng bộ ${maps.routes.size} tuyến, ${maps.towers.size} trụ, ${maps.inspections.size} đợt kiểm tra`,
  );

  await writeAuditLog(user, {
    action: 'migrate',
    targetType: 'workspace',
    targetId: WORKSPACE_ID,
    targetLabel: 'Dữ liệu toàn hệ thống',
    summary: `Chuyển đổi / đồng bộ toàn bộ: ${maps.facilities.size} công trình, ${maps.routes.size} tuyến, ${maps.towers.size} trụ, ${maps.inspections.size} đợt KT, ${maps.photos.size} ảnh`,
  });

  return {
    facilities: maps.facilities.size,
    routes: maps.routes.size,
    towers: maps.towers.size,
    inspections: maps.inspections.size,
    photos: maps.photos.size,
  };
}

/**
 * Fetches live document counts directly from Firestore for pre/post migration verification.
 */
export async function verifyCloudDatasetCounts(): Promise<CloudCounts> {
  const [facSnap, routeSnap, towerSnap, inspSnap, photoSnap] = await Promise.all([
    getDocs(query(collection(db, 'facilities'), where('workspaceId', '==', WORKSPACE_ID))),
    getDocs(query(collection(db, 'routes'), where('workspaceId', '==', WORKSPACE_ID))),
    getDocs(query(collection(db, 'towers'), where('workspaceId', '==', WORKSPACE_ID))),
    getDocs(query(collection(db, 'inspections'), where('workspaceId', '==', WORKSPACE_ID))),
    getDocs(query(collection(db, 'photos'), where('workspaceId', '==', WORKSPACE_ID))),
  ]);
  return {
    facilities: facSnap.size,
    routes: routeSnap.size,
    towers: towerSnap.size,
    inspections: inspSnap.size,
    photos: photoSnap.size,
  };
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

  const sortedPhotos = [...photosDocs].sort(
    (a, b) => (a.capturedAt || '').localeCompare(b.capturedAt || '') || a.id.localeCompare(b.id),
  );

  for (const p of sortedPhotos) {
    if (p.ownerKind === 'route') {
      const list = routePhotos.get(p.ownerId) ?? [];
      list.push({
        id: p.id,
        category: p.category,
        dataUrl: p.dataUrl,
        storagePath: p.storagePath,
        caption: p.caption,
        capturedAt: p.capturedAt,
        fileName: p.fileName,
        uploadedByUid: p.updatedByUid,
        uploadedByName: p.updatedByName,
        createdAtServer: tsToIso(p.serverUpdatedAt ?? p.createdAt),
      });
      routePhotos.set(p.ownerId, list);
    } else if (p.ownerKind === 'tower') {
      const list = towerPhotos.get(p.ownerId) ?? [];
      list.push({
        id: p.id,
        category: p.category,
        dataUrl: p.dataUrl,
        storagePath: p.storagePath,
        caption: p.caption,
        capturedAt: p.capturedAt,
        fileName: p.fileName,
        uploadedByUid: p.updatedByUid,
        uploadedByName: p.updatedByName,
        createdAtServer: tsToIso(p.serverUpdatedAt ?? p.createdAt),
      });
      towerPhotos.set(p.ownerId, list);
    } else if (p.ownerKind === 'inspection') {
      const list = inspPhotos.get(p.ownerId) ?? [];
      list.push({
        id: p.id,
        dataUrl: p.dataUrl,
        storagePath: p.storagePath,
        caption: p.caption,
        capturedAt: p.capturedAt,
        fileName: p.fileName,
        uploadedByUid: p.updatedByUid,
        uploadedByName: p.updatedByName,
        createdAtServer: tsToIso(p.serverUpdatedAt ?? p.createdAt),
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
      createdByUid: insp.createdByUid,
      createdByName: insp.createdByName,
      createdAtServer: tsToIso(insp.createdAt),
      updatedByUid: insp.updatedByUid,
      updatedByName: insp.updatedByName,
      updatedAtServer: tsToIso(insp.serverUpdatedAt),
      revision: insp.revision ?? 1,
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
      createdByUid: r.createdByUid,
      createdByName: r.createdByName,
      createdAtServer: tsToIso(r.createdAt),
      updatedByUid: r.updatedByUid,
      updatedByName: r.updatedByName,
      updatedAtServer: tsToIso(r.serverUpdatedAt),
      revision: r.revision ?? 1,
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
      createdByUid: t.createdByUid,
      createdByName: t.createdByName,
      createdAtServer: tsToIso(t.createdAt),
      updatedByUid: t.updatedByUid,
      updatedByName: t.updatedByName,
      updatedAtServer: tsToIso(t.serverUpdatedAt),
      revision: t.revision ?? 1,
    }));

  const lastSavedAt =
    meta?.serverUpdatedAt && typeof meta.serverUpdatedAt.toDate === 'function'
      ? meta.serverUpdatedAt.toDate().toISOString()
      : new Date().toISOString();

  return {
    version: typeof meta?.version === 'number' ? meta.version : 6,
    lastSavedAt,
    facilities,
    routes,
    towers,
  };
}

/**
 * Subscribes to all shared workspace collections in real time via Firestore onSnapshot.
 * Tracks metadata (fromCache / hasPendingWrites) so offline vs server-confirmed writes are clear.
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

  const cacheFlags = {
    meta: true,
    facilities: true,
    routes: true,
    towers: true,
    inspections: true,
    photos: true,
  };

  const pendingFlags = {
    meta: false,
    facilities: false,
    routes: false,
    towers: false,
    inspections: false,
    photos: false,
  };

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
      const photoStoragePaths = new Map<string, string>();
      for (const p of photos) {
        if (p.storagePath) {
          photoStoragePaths.set(p.id, p.storagePath);
        }
      }
      const existingIds: CloudExistingIds = {
        workspaceExists,
        facilities: new Set(facilities.map((d) => d.id)),
        routes: new Set(routes.map((d) => d.id)),
        towers: new Set(towers.map((d) => d.id)),
        inspections: new Set(inspections.map((d) => d.id)),
        photos: new Set(photos.map((d) => d.id)),
        photoStoragePaths,
      };
      const hasAnyData = routes.length > 0 || towers.length > 0 || facilities.length > 0;
      const dataset = hasAnyData
        ? assembleDataset(facilities, routes, towers, inspections, photos, meta)
        : null;

      const fromCache = Object.values(cacheFlags).some(Boolean);
      const hasPendingWrites = Object.values(pendingFlags).some(Boolean);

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
        fromCache,
        hasPendingWrites,
      });
    }, 60);
  };

  const reportError = (error: unknown, path: string, op: OperationType) => {
    const rawMsg = error instanceof Error ? error.message : String(error);
    if (rawMsg.toLowerCase().includes('quota exceeded')) {
      onError('Đã đạt giới hạn sử dụng miễn phí trong ngày của cơ sở dữ liệu. Giới hạn sẽ đặt lại vào ngày mai.');
      return;
    }
    if (rawMsg.toLowerCase().includes('permission') || rawMsg.toLowerCase().includes('missing or insufficient')) {
      onError('Tài khoản hiện tại chưa được cấp quyền truy cập dữ liệu hoặc phiên đăng nhập đã hết hạn.');
      return;
    }
    onError('Không thể kết nối đồng bộ thời gian thực. Vui lòng kiểm tra kết nối Internet hoặc thử lại.');
    try {
      handleFirestoreError(error, op, path);
    } catch {
      // Already logged structured error info
    }
  };

  const unsubMeta = onSnapshot(
    doc(db, 'workspace', WORKSPACE_ID),
    { includeMetadataChanges: true },
    (snap) => {
      workspaceExists = snap.exists();
      meta = snap.exists() ? (snap.data() as WorkspaceMeta) : null;
      cacheFlags.meta = snap.metadata.fromCache;
      pendingFlags.meta = snap.metadata.hasPendingWrites;
      ready.meta = true;
      scheduleEmit();
    },
    (err) => reportError(err, `workspace/${WORKSPACE_ID}`, OperationType.GET),
  );

  const unsubFacilities = onSnapshot(
    query(collection(db, 'facilities'), where('workspaceId', '==', WORKSPACE_ID), limit(50)),
    { includeMetadataChanges: true },
    (snap) => {
      facilities = snap.docs.map((d) => d.data() as CloudFacilityDoc);
      cacheFlags.facilities = snap.metadata.fromCache;
      pendingFlags.facilities = snap.metadata.hasPendingWrites;
      ready.facilities = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'facilities', OperationType.LIST),
  );

  const unsubRoutes = onSnapshot(
    query(collection(db, 'routes'), where('workspaceId', '==', WORKSPACE_ID), limit(100)),
    { includeMetadataChanges: true },
    (snap) => {
      routes = snap.docs.map((d) => d.data() as CloudRouteDoc);
      cacheFlags.routes = snap.metadata.fromCache;
      pendingFlags.routes = snap.metadata.hasPendingWrites;
      ready.routes = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'routes', OperationType.LIST),
  );

  const unsubTowers = onSnapshot(
    query(collection(db, 'towers'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    { includeMetadataChanges: true },
    (snap) => {
      towers = snap.docs.map((d) => d.data() as CloudTowerDoc);
      cacheFlags.towers = snap.metadata.fromCache;
      pendingFlags.towers = snap.metadata.hasPendingWrites;
      ready.towers = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'towers', OperationType.LIST),
  );

  const unsubInspections = onSnapshot(
    query(collection(db, 'inspections'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    { includeMetadataChanges: true },
    (snap) => {
      inspections = snap.docs.map((d) => d.data() as CloudInspectionDoc);
      cacheFlags.inspections = snap.metadata.fromCache;
      pendingFlags.inspections = snap.metadata.hasPendingWrites;
      ready.inspections = true;
      scheduleEmit();
    },
    (err) => reportError(err, 'inspections', OperationType.LIST),
  );

  const unsubPhotos = onSnapshot(
    query(collection(db, 'photos'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    { includeMetadataChanges: true },
    (snap) => {
      photos = snap.docs.map((d) => d.data() as CloudPhotoDoc);
      cacheFlags.photos = snap.metadata.fromCache;
      pendingFlags.photos = snap.metadata.hasPendingWrites;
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

// ---- Alert Rules Config & Separate Alert Handling History Sync ----

export function buildAlertStateDocId(inspectionId: string, anomalyKey: string): string {
  const cleanInsp = sanitizeFirestoreId(inspectionId).slice(0, 60);
  const cleanKey = sanitizeFirestoreId(anomalyKey).slice(0, 60);
  return `${cleanInsp}__${cleanKey}`.slice(0, 128);
}

export function subscribeToAlertConfigAndStates(
  onConfig: (config: AlertRuleConfig) => void,
  onStates: (states: Record<string, AlertHandlingState>) => void,
): () => void {
  const defaults = createDefaultAlertRuleConfig();

  const unsubConfig = onSnapshot(
    doc(db, 'alert_configs', ALERT_CONFIG_DOC_ID),
    (snap) => {
      if (!snap.exists()) {
        onConfig(defaults);
        return;
      }
      const raw = snap.data() as Record<string, unknown>;
      onConfig({
        id: ALERT_CONFIG_DOC_ID,
        keywords: Array.isArray(raw.keywords)
          ? (raw.keywords as AlertRuleConfig['keywords'])
          : defaults.keywords,
        negationPhrases: Array.isArray(raw.negationPhrases)
          ? (raw.negationPhrases as string[])
          : defaults.negationPhrases,
        riskPhrases: Array.isArray(raw.riskPhrases)
          ? (raw.riskPhrases as string[])
          : defaults.riskPhrases,
        preventionPhrases: Array.isArray(raw.preventionPhrases)
          ? (raw.preventionPhrases as string[])
          : defaults.preventionPhrases,
        remediationPhrases: Array.isArray(raw.remediationPhrases)
          ? (raw.remediationPhrases as string[])
          : defaults.remediationPhrases,
        verificationPhrases: Array.isArray(raw.verificationPhrases)
          ? (raw.verificationPhrases as string[])
          : defaults.verificationPhrases,
        objectPatterns: Array.isArray(raw.objectPatterns)
          ? (raw.objectPatterns as string[])
          : defaults.objectPatterns,
        updatedAt: tsToIso(raw.serverUpdatedAt),
        updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
        updatedByName: typeof raw.updatedByName === 'string' ? raw.updatedByName : undefined,
      });
    },
    (err) => {
      console.warn('Alert config subscription warning:', err);
    },
  );

  const unsubStates = onSnapshot(
    query(collection(db, 'alert_states'), where('workspaceId', '==', WORKSPACE_ID), limit(500)),
    (snap) => {
      const map: Record<string, AlertHandlingState> = {};
      snap.docs.forEach((d) => {
        const raw = d.data() as Record<string, unknown>;
        const state: AlertHandlingState = {
          id: String(raw.id ?? d.id),
          inspectionId: String(raw.inspectionId ?? ''),
          targetKind: raw.targetKind === 'route' ? 'route' : 'tower',
          targetId: String(raw.targetId ?? ''),
          anomalyKey: String(raw.anomalyKey ?? ''),
          keyword: String(raw.keyword ?? ''),
          category: (raw.category as AlertHandlingState['category']) || 'actual_defect',
          excerpt: String(raw.excerpt ?? ''),
          status: (raw.status as AlertHandlingStatus) || 'pending',
          note: String(raw.note ?? ''),
          history: Array.isArray(raw.history)
            ? (raw.history as AlertHandlingHistoryItem[])
            : [],
          updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
          updatedByName: typeof raw.updatedByName === 'string' ? raw.updatedByName : undefined,
          createdAt: tsToIso(raw.createdAt),
          updatedAt: tsToIso(raw.serverUpdatedAt),
        };
        map[state.id] = state;
      });
      onStates(map);
    },
    (err) => {
      console.warn('Alert states subscription warning:', err);
    },
  );

  return () => {
    unsubConfig();
    unsubStates();
  };
}

export async function saveAlertConfigToCloud(
  config: AlertRuleConfig,
  user: User,
): Promise<void> {
  const ref = doc(db, 'alert_configs', ALERT_CONFIG_DOC_ID);
  const existing = await getDoc(ref);
  const payload = {
    workspaceId: WORKSPACE_ID,
    id: ALERT_CONFIG_DOC_ID,
    keywords: config.keywords.slice(0, 200).map((k) => ({
      id: sanitizeFirestoreId(k.id),
      keyword: truncateStr(k.keyword, 120),
      group: k.group,
      severity: k.severity,
      enabled: Boolean(k.enabled),
      ...(k.aliases && k.aliases.length > 0
        ? { aliases: k.aliases.slice(0, 20).map((a) => truncateStr(a, 120)) }
        : {}),
      ...(k.note ? { note: truncateStr(k.note, 240) } : {}),
    })),
    negationPhrases: config.negationPhrases.slice(0, 100).map((p) => truncateStr(p, 120)),
    riskPhrases: config.riskPhrases.slice(0, 100).map((p) => truncateStr(p, 120)),
    preventionPhrases: config.preventionPhrases.slice(0, 100).map((p) => truncateStr(p, 120)),
    remediationPhrases: config.remediationPhrases.slice(0, 100).map((p) => truncateStr(p, 120)),
    verificationPhrases: config.verificationPhrases.slice(0, 100).map((p) => truncateStr(p, 120)),
    objectPatterns: config.objectPatterns.slice(0, 150).map((p) => truncateStr(p, 120)),
    updatedByUid: user.uid,
    updatedByName: getEditorName(user),
    serverUpdatedAt: serverTimestamp(),
  };

  try {
    if (existing.exists()) {
      const { id: _id, workspaceId: _w, ...updateFields } = payload;
      await updateDoc(ref, updateFields);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    await writeAuditLog(user, {
      action: 'update',
      targetType: 'workspace',
      targetId: ALERT_CONFIG_DOC_ID,
      targetLabel: 'Bộ từ khóa & quy tắc cảnh báo',
      summary: `Cập nhật bộ từ khóa cảnh báo (${payload.keywords.length} từ khóa)`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      existing.exists() ? OperationType.UPDATE : OperationType.CREATE,
      `alert_configs/${ALERT_CONFIG_DOC_ID}`,
    );
  }
}

export async function upsertAlertHandlingStateToCloud(
  state: AlertHandlingState,
  user: User,
): Promise<void> {
  const docId = buildAlertStateDocId(state.inspectionId, state.anomalyKey);
  const ref = doc(db, 'alert_states', docId);
  const existing = await getDoc(ref);

  const boundedHistory = state.history.slice(-40).map((h) => ({
    status: h.status,
    note: truncateStr(h.note, 500),
    updatedByName: truncateStr(h.updatedByName, 120),
    updatedAt: truncateStr(h.updatedAt, 64),
  }));

  try {
    if (existing.exists()) {
      await updateDoc(ref, {
        category: state.category,
        excerpt: truncateStr(state.excerpt, 1000),
        status: state.status,
        note: truncateStr(state.note, 1000),
        history: boundedHistory,
        updatedByUid: user.uid,
        updatedByName: getEditorName(user),
        serverUpdatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        workspaceId: WORKSPACE_ID,
        id: docId,
        inspectionId: sanitizeFirestoreId(state.inspectionId),
        targetKind: state.targetKind,
        targetId: sanitizeFirestoreId(state.targetId),
        anomalyKey: truncateStr(state.anomalyKey, 128),
        keyword: truncateStr(state.keyword, 120),
        category: state.category,
        excerpt: truncateStr(state.excerpt, 1000),
        status: state.status,
        note: truncateStr(state.note, 1000),
        history: boundedHistory,
        updatedByUid: user.uid,
        updatedByName: getEditorName(user),
        createdAt: serverTimestamp(),
        serverUpdatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog(user, {
      action: 'update',
      targetType: 'inspection',
      targetId: sanitizeFirestoreId(state.inspectionId),
      targetLabel: `Cảnh báo: ${state.keyword}`,
      summary: `Cập nhật xử lý cảnh báo "${state.keyword}" -> ${state.status}`,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      existing.exists() ? OperationType.UPDATE : OperationType.CREATE,
      `alert_states/${docId}`,
    );
  }
}

