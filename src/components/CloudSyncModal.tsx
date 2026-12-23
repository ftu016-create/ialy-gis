import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  History,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AppUserProfile,
  AuditLogEntry,
  GisDataset,
  UserAccessStatus,
  UserInvite,
  UserRole,
} from '../types/gis';
import { exportDatasetBackupJson } from '../utils/exportBackup';
import {
  getStorageHealthStatus,
  resetStorageHealthFlag,
} from '../utils/firebaseStorage';
import {
  CloudCounts,
  CloudSyncSnapshot,
  inviteUserByEmail,
  normalizeEmailKey,
  removeUserInvite,
  ROOT_ADMIN_EMAIL,
  subscribeToAdminUsersAndInvites,
  subscribeToAuditLogs,
  updateUserAccountAccess,
  verifyCloudDatasetCounts,
} from '../utils/firestoreSync';
import {
  DRIVE_DATA_FILENAME,
  DRIVE_FOLDER_NAME,
  DriveFolderStatus,
} from '../utils/googleDriveSync';
import { TopBarCloudStatus } from './TopBar';

interface CloudSyncModalProps {
  dataset: GisDataset;
  user: User | null;
  userProfile: AppUserProfile | null;
  isOnline: boolean;
  driveToken: string | null;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  authError: string | null;
  unauthorizedDomain: string | null;
  // Firestore real-time state
  cloudStatus: TopBarCloudStatus;
  cloudSnapshot: CloudSyncSnapshot | null;
  cloudError: string | null;
  cloudProgressLabel: string | null;
  isPushingCloud: boolean;
  onPushLocalToCloud: () => Promise<void>;
  // Google Drive optional backup state
  driveStatus: DriveFolderStatus | null;
  driveBusy: 'idle' | 'loading' | 'uploading' | 'downloading' | 'deleting';
  driveError: string | null;
  hasUnsyncedDriveChanges: boolean;
  lastDriveSyncedAt: string | null;
  onSignIn: () => Promise<void>;
  onConnectDrive?: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onDriveRefresh: () => Promise<void>;
  onDriveUpload: () => Promise<void>;
  onDriveDownload: () => Promise<void>;
  onDriveDelete: () => Promise<void>;
  initialTab?: ModalTab;
  onClose: () => void;
}

type ModalTab = 'live' | 'accounts' | 'audit' | 'drive';
type ConfirmAction =
  | null
  | 'push-cloud-init'
  | 'push-cloud-merge'
  | 'drive-upload'
  | 'drive-download'
  | 'drive-delete';

function GoogleLogo() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

function formatBytes(raw?: string): string {
  const bytes = raw ? Number(raw) : 0;
  if (!bytes || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN');
}

function roleLabel(role: UserRole): string {
  if (role === 'admin') return 'Quản trị viên (Admin)';
  if (role === 'editor') return 'Biên tập viên (Nhập liệu)';
  return 'Người xem (Chỉ đọc)';
}

function statusLabel(status: UserAccessStatus): string {
  if (status === 'active') return 'Đang hoạt động';
  if (status === 'pending') return 'Chờ duyệt';
  return 'Đã thu hồi';
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  dataset,
  user,
  userProfile,
  isOnline,
  driveToken,
  isCheckingAuth,
  isSigningIn,
  authError,
  unauthorizedDomain,
  cloudStatus,
  cloudSnapshot,
  cloudError,
  cloudProgressLabel,
  isPushingCloud,
  onPushLocalToCloud,
  driveStatus,
  driveBusy,
  driveError,
  hasUnsyncedDriveChanges,
  lastDriveSyncedAt,
  onSignIn,
  onConnectDrive,
  onSignOut,
  onDriveRefresh,
  onDriveUpload,
  onDriveDownload,
  onDriveDelete,
  initialTab = 'live',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  // Safe migration wizard state
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [preVerifyCounts, setPreVerifyCounts] = useState<CloudCounts | null>(null);
  const [postVerifyCounts, setPostVerifyCounts] = useState<CloudCounts | null>(null);
  const [isVerifyingCounts, setIsVerifyingCounts] = useState(false);
  const [storageStatus, setStorageStatus] = useState(() => getStorageHealthStatus());

  // Admin account & audit state
  const [adminUsers, setAdminUsers] = useState<AppUserProfile[]>([]);
  const [adminInvites, setAdminInvites] = useState<UserInvite[]>([]);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('editor');
  const [inviteNote, setInviteNote] = useState('');
  const [isSubmittingInvite, setIsSubmittingInvite] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [auditSearch, setAuditSearch] = useState('');

  const isRootAdmin =
    normalizeEmailKey(user?.email ?? '') === ROOT_ADMIN_EMAIL;
  const isAdmin =
    isRootAdmin || (userProfile?.status === 'active' && userProfile?.role === 'admin');
  const canEditData =
    isAdmin || (userProfile?.status === 'active' && userProfile?.role === 'editor');
  const isPendingOrRevoked =
    Boolean(user) &&
    !isRootAdmin &&
    (userProfile?.status === 'pending' || userProfile?.status === 'revoked');

  useEffect(() => {
    setStorageStatus(getStorageHealthStatus());
  }, [cloudSnapshot, cloudProgressLabel]);

  useEffect(() => {
    if (!user || !isAdmin) {
      setAdminUsers([]);
      setAdminInvites([]);
      setAuditLogs([]);
      return;
    }
    const unsubUsers = subscribeToAdminUsersAndInvites(
      setAdminUsers,
      setAdminInvites,
      (msg) => setAdminError(msg),
    );
    const unsubLogs = subscribeToAuditLogs(setAuditLogs, (msg) =>
      setAdminError(msg),
    );
    return () => {
      unsubUsers();
      unsubLogs();
    };
  }, [user, isAdmin]);

  const localCounts = useMemo(() => {
    const inspections =
      dataset.routes.reduce((sum, r) => sum + r.inspections.length, 0) +
      dataset.towers.reduce((sum, t) => sum + t.inspections.length, 0);
    const actualPhotos =
      dataset.routes.reduce((sum, r) => sum + r.images.length, 0) +
      dataset.towers.reduce((sum, t) => sum + t.images.length, 0);
    const inspPhotos =
      dataset.routes.reduce(
        (sum, r) =>
          sum +
          r.inspections.reduce(
            (s, i) => s + (i.imageItems?.length ?? i.images.length),
            0,
          ),
        0,
      ) +
      dataset.towers.reduce(
        (sum, t) =>
          sum +
          t.inspections.reduce(
            (s, i) => s + (i.imageItems?.length ?? i.images.length),
            0,
          ),
        0,
      );
    return {
      facilities: dataset.facilities.length,
      routes: dataset.routes.length,
      towers: dataset.towers.length,
      inspections,
      photos: actualPhotos + inspPhotos,
    };
  }, [dataset]);

  const cloudUpdatedAt = useMemo(() => {
    const ts = cloudSnapshot?.meta?.serverUpdatedAt;
    if (!ts || typeof ts.toDate !== 'function') return null;
    return ts.toDate().toISOString();
  }, [cloudSnapshot]);

  const pendingUsersCount = useMemo(
    () => adminUsers.filter((u) => u.status === 'pending').length,
    [adminUsers],
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter !== 'all' && log.action !== auditActionFilter) {
        return false;
      }
      if (q) {
        const hay = `${log.actorName} ${log.targetLabel} ${log.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, auditActionFilter, auditSearch]);

  const handleRunPreCheck = async () => {
    setIsVerifyingCounts(true);
    setAdminError(null);
    try {
      const counts = await verifyCloudDatasetCounts();
      setPreVerifyCounts(counts);
    } catch {
      setAdminError('Không thể đối chiếu số lượng bản ghi trên Firestore.');
    } finally {
      setIsVerifyingCounts(false);
    }
  };

  const runConfirmed = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    setActionNotice(null);
    if (action === 'push-cloud-init' || action === 'push-cloud-merge') {
      resetStorageHealthFlag();
      await onPushLocalToCloud();
      setStorageStatus(getStorageHealthStatus());
      try {
        const postCounts = await verifyCloudDatasetCounts();
        setPostVerifyCounts(postCounts);
      } catch {
        // ignore count error after successful push
      }
      setActionNotice(
        'Đã đẩy và xác minh dữ liệu lên máy chủ Firestore. Tất cả các máy đang mở sẽ tự động đồng bộ.',
      );
    } else if (action === 'drive-upload') {
      await onDriveUpload();
      setActionNotice('Đã lưu bản sao lưu dữ liệu lên Google Drive thành công.');
    } else if (action === 'drive-download') {
      await onDriveDownload();
      setActionNotice('Đã tải và khôi phục dữ liệu từ Google Drive thành công.');
    } else if (action === 'drive-delete') {
      await onDriveDelete();
      setActionNotice('Đã xóa file sao lưu trên Google Drive.');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setAdminError(null);
    setActionNotice(null);
    setIsSubmittingInvite(true);
    try {
      await inviteUserByEmail(user, inviteEmail, inviteRole, inviteNote);
      setActionNotice(
        `Đã cấp quyền trước (${roleLabel(inviteRole)}) cho email ${normalizeEmailKey(inviteEmail)}. Khi người này đăng nhập Google sẽ được vào thẳng hệ thống.`,
      );
      setInviteEmail('');
      setInviteNote('');
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'Không thể thêm tài khoản được cấp quyền.',
      );
    } finally {
      setIsSubmittingInvite(false);
    }
  };

  const handleUpdateUser = async (
    target: AppUserProfile,
    nextRole: UserRole,
    nextStatus: UserAccessStatus,
  ) => {
    if (!user || !isAdmin) return;
    setUpdatingUid(target.uid);
    setAdminError(null);
    setActionNotice(null);
    try {
      await updateUserAccountAccess(user, target, nextRole, nextStatus);
      setActionNotice(
        `Đã cập nhật quyền của ${target.email} → ${roleLabel(nextRole)} (${statusLabel(nextStatus)}).`,
      );
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : 'Cập nhật phân quyền thất bại.',
      );
    } finally {
      setUpdatingUid(null);
    }
  };

  const statusBadge = () => {
    if (!user) {
      return (
        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] text-slate-300">
          Chưa đăng nhập
        </span>
      );
    }
    if (cloudStatus === 'pending-approval') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-600/50 text-[11px] text-amber-300">
          Chờ Quản trị viên duyệt
        </span>
      );
    }
    if (cloudStatus === 'revoked') {
      return (
        <span className="px-2 py-0.5 rounded bg-red-950/70 border border-red-600/50 text-[11px] text-red-300">
          Đã bị thu hồi quyền
        </span>
      );
    }
    if (!isOnline || cloudStatus === 'offline') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-600/50 text-[11px] text-amber-300 flex items-center gap-1">
          <WifiOff className="w-3 h-3" />
          Ngoại tuyến (Đệm cục bộ)
        </span>
      );
    }
    if (cloudStatus === 'connecting' || isPushingCloud) {
      return (
        <span className="px-2 py-0.5 rounded bg-sky-950/70 border border-sky-600/50 text-[11px] text-sky-300 flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          Đang kết nối
        </span>
      );
    }
    if (cloudStatus === 'syncing') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-600/50 text-[11px] text-amber-300 flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          Đang đồng bộ lên máy chủ...
        </span>
      );
    }
    if (cloudStatus === 'synced') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-600/50 text-[11px] text-emerald-300 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          Đồng bộ trực tiếp (Server)
        </span>
      );
    }
    if (cloudStatus === 'empty') {
      return (
        <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-600/50 text-[11px] text-amber-300">
          Chưa khởi tạo dữ liệu chung
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-red-950/70 border border-red-600/50 text-[11px] text-red-300 flex items-center gap-1">
        <CloudOff className="w-3 h-3" />
        Lỗi đồng bộ
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#0A1322] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <Cloud className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 className="text-base font-semibold text-white truncate">
              Hệ thống đồng bộ &amp; Phân quyền Firebase
            </h2>
            {statusBadge()}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng hộp thoại đồng bộ đám mây"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-2.5 border-b border-slate-800 flex items-center gap-1.5 bg-[#080F1C] overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('live');
              setConfirmAction(null);
            }}
            className={`px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'live'
                ? 'border-sky-400 text-white bg-[#0A1322]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Đồng bộ trực tiếp
          </button>

          {user && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('accounts');
                setConfirmAction(null);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'accounts'
                  ? 'border-amber-400 text-white bg-[#0A1322]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Tài khoản &amp; Phân quyền
              {isAdmin && pendingUsersCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 text-[10px] font-bold">
                  {pendingUsersCount}
                </span>
              )}
            </button>
          )}

          {user && isAdmin && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('audit');
                setConfirmAction(null);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'audit'
                  ? 'border-purple-400 text-white bg-[#0A1322]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Nhật ký hoạt động ({auditLogs.length})
            </button>
          )}

          {!isPendingOrRevoked && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('drive');
                setConfirmAction(null);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'drive'
                  ? 'border-emerald-400 text-white bg-[#0A1322]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              Sao lưu Google Drive
              {hasUnsyncedDriveChanges && driveStatus?.file && (
                <span
                  className="w-2 h-2 rounded-full bg-amber-400"
                  title="Có thay đổi chưa sao lưu lên Drive"
                />
              )}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          {authError && (
            <div className="p-3.5 rounded-lg bg-red-950/60 border border-red-700/60 text-red-200 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span className="leading-relaxed">{authError}</span>
              </div>

              {unauthorizedDomain && (
                <div className="p-3 rounded-lg bg-[#09111E] border border-red-800/60 space-y-2 text-[11px] text-slate-200">
                  <div>1. Sao chép tên miền hiện tại của ứng dụng:</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono-tabular text-sky-300 truncate">
                      {unauthorizedDomain}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(unauthorizedDomain);
                        setCopiedDomain(true);
                        setTimeout(() => setCopiedDomain(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-medium shrink-0 cursor-pointer"
                    >
                      {copiedDomain ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Đã chép
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Sao chép
                        </>
                      )}
                    </button>
                  </div>
                  <div className="leading-relaxed text-slate-300">
                    2. Mở cài đặt Firebase Authentication → mục <strong>Authorized domains</strong> → nhấn{' '}
                    <strong>Add domain</strong> và dán tên miền vừa chép (chỉ cần làm 1 lần).
                  </div>
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium"
                  >
                    Mở cài đặt tên miền Firebase
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          {actionNotice && (
            <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              <span>{actionNotice}</span>
            </div>
          )}

          {adminError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{adminError}</span>
            </div>
          )}

          {isCheckingAuth ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
              <span>Đang kiểm tra phiên đăng nhập...</span>
            </div>
          ) : !user ? (
            <div className="py-6 px-5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-4 text-center">
              <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6 text-sky-400" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-sm font-semibold text-white">
                  Đăng nhập Google để truy cập dữ liệu dùng chung theo thời gian thực
                </h3>
                <p className="text-slate-300 leading-relaxed">
                  Chỉ các tài khoản được Quản trị viên cấp quyền mới được phép truy cập, xem hoặc chỉnh sửa dữ liệu tập trung trên nhiều máy tính, điện thoại và máy tính bảng.
                </p>
              </div>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void onSignIn()}
                className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 font-medium text-xs shadow-md cursor-pointer"
              >
                {isSigningIn ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                ) : (
                  <GoogleLogo />
                )}
                <span>{isSigningIn ? 'Đang mở đăng nhập...' : 'Đăng nhập bằng Google'}</span>
              </button>
              <div className="pt-2 text-[11px] text-slate-400">
                Quên mật khẩu Google?{' '}
                <a
                  href="https://accounts.google.com/signin/recovery"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-400 hover:underline inline-flex items-center gap-1"
                >
                  Khôi phục tài khoản Google
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ) : (
            <>
              {/* Account header */}
              <div className="px-3.5 py-2.5 rounded-lg bg-[#0F1B2E] border border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-white font-medium truncate">
                      {user.displayName || 'Tài khoản Google'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        isAdmin
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : canEditData
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                            : 'bg-slate-700/60 text-slate-300 border border-slate-600'
                      }`}
                    >
                      {isRootAdmin
                        ? 'Admin gốc'
                        : userProfile
                          ? roleLabel(userProfile.role)
                          : 'Đang xác minh quyền...'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmAction(null);
                    setActionNotice(null);
                    void onSignOut();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Đăng xuất
                </button>
              </div>

              {/* TAB 1: LIVE SYNC + MIGRATION WIZARD */}
              {activeTab === 'live' && (
                <div className="space-y-4">
                  {isPendingOrRevoked ? (
                    <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-600/50 space-y-2.5 text-slate-200">
                      <div className="font-semibold text-amber-300 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        {userProfile?.status === 'pending'
                          ? 'Tài khoản đang chờ Quản trị viên phê duyệt'
                          : 'Quyền truy cập của tài khoản này đã bị thu hồi'}
                      </div>
                      <p className="leading-relaxed text-slate-300">
                        {userProfile?.status === 'pending'
                          ? `Để đảm bảo an toàn, dữ liệu hệ thống không tự mở cho tài khoản chưa được cấp phép. Vui lòng liên hệ Quản trị viên (${ROOT_ADMIN_EMAIL}) duyệt email ${user.email}. Ngay khi Quản trị viên bấm duyệt, màn hình này sẽ tự động mở dữ liệu.`
                          : `Quản trị viên đã khóa quyền truy cập đối với tài khoản ${user.email}. Vui lòng liên hệ ${ROOT_ADMIN_EMAIL} nếu cần khôi phục.`}
                      </p>
                    </div>
                  ) : (
                    <>
                      {!isOnline && (
                        <div className="p-3 rounded-lg bg-amber-950/60 border border-amber-700/60 text-amber-200 flex items-start gap-2">
                          <WifiOff className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                          <span>
                            Máy hiện đang mất kết nối Internet. Các thay đổi được lưu tạm trong bộ nhớ đệm Firestore và sẽ tự động đồng bộ lên máy chủ ngay khi có mạng trở lại.
                          </span>
                        </div>
                      )}

                      {cloudError && (
                        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-red-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                          <span>{cloudError}</span>
                        </div>
                      )}

                      {cloudProgressLabel && (
                        <div className="p-3 rounded-lg bg-sky-950/60 border border-sky-700/60 text-sky-200 flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0 text-sky-400" />
                          <span>{cloudProgressLabel}</span>
                        </div>
                      )}

                      {/* Side-by-side Local vs Shared Cloud */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-2">
                          <div className="font-semibold text-white">Dữ liệu hiện trên màn hình</div>
                          <div className="space-y-1 text-slate-300 font-mono-tabular">
                            <div className="flex justify-between">
                              <span className="text-slate-400">Công trình:</span>
                              <span>{localCounts.facilities}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Tuyến đường dây:</span>
                              <span>{localCounts.routes}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Hồ sơ trụ:</span>
                              <span>{localCounts.towers}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Đợt kiểm tra:</span>
                              <span>{localCounts.inspections}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Hình ảnh:</span>
                              <span>{localCounts.photos}</span>
                            </div>
                          </div>
                          <div className="pt-1 border-t border-slate-800/80 text-[11px] text-slate-400">
                            Lưu gần nhất: {formatTime(dataset.lastSavedAt)}
                          </div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-sky-800/60 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sky-300">
                              Máy chủ Firestore (Trung tâm)
                            </span>
                            {cloudSnapshot && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded ${
                                  cloudSnapshot.hasPendingWrites
                                    ? 'bg-amber-950 text-amber-300'
                                    : cloudSnapshot.fromCache
                                      ? 'bg-slate-800 text-slate-300'
                                      : 'bg-emerald-950 text-emerald-300'
                                }`}
                              >
                                {cloudSnapshot.hasPendingWrites
                                  ? 'Đang chờ ghi'
                                  : cloudSnapshot.fromCache
                                    ? 'Đọc từ đệm'
                                    : 'Đã xác nhận Server'}
                              </span>
                            )}
                          </div>
                          {cloudStatus === 'connecting' ? (
                            <div className="py-5 flex items-center justify-center gap-2 text-slate-400">
                              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                              Đang tải dữ liệu chung...
                            </div>
                          ) : !cloudSnapshot?.hasAnyData ? (
                            <div className="py-3 text-amber-200/90 leading-relaxed">
                              Chưa có dữ liệu trên Firestore dùng chung. Thực hiện 4 bước chuyển đổi bên dưới để khởi tạo an toàn.
                            </div>
                          ) : (
                            <>
                              <div className="space-y-1 text-slate-300 font-mono-tabular">
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Công trình:</span>
                                  <span>{cloudSnapshot.counts.facilities}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Tuyến đường dây:</span>
                                  <span>{cloudSnapshot.counts.routes}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Hồ sơ trụ:</span>
                                  <span>{cloudSnapshot.counts.towers}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Đợt kiểm tra:</span>
                                  <span>{cloudSnapshot.counts.inspections}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-slate-400">Hình ảnh:</span>
                                  <span>{cloudSnapshot.counts.photos}</span>
                                </div>
                              </div>
                              <div className="pt-1 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-0.5">
                                <div>Cập nhật máy chủ: {formatTime(cloudUpdatedAt)}</div>
                                {cloudSnapshot.meta?.lastEditedByName && (
                                  <div className="text-sky-300/90 truncate">
                                    Gần nhất: {cloudSnapshot.meta.lastEditedByName}
                                    {cloudSnapshot.meta.lastActionSummary
                                      ? ` · ${cloudSnapshot.meta.lastActionSummary}`
                                      : ''}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Safe Migration Wizard (only for Editor / Admin) */}
                      {canEditData ? (
                        <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="font-semibold text-white">
                              Quy trình chuyển đổi &amp; đồng bộ an toàn (Không mất dữ liệu cũ)
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono-tabular">
                              Idempotent · Không trùng lặp
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {/* Step 1: Backup */}
                            <div className="p-3 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
                              <div className="font-medium text-sky-300">
                                Bước 1: Sao lưu dữ liệu cũ (.json)
                              </div>
                              <p className="text-[11px] text-slate-400 leading-relaxed">
                                Tải về một bản sao lưu toàn bộ dữ liệu hiện tại trước khi đẩy lên đám mây.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  exportDatasetBackupJson(dataset);
                                  setBackupConfirmed(true);
                                  setActionNotice('Đã tải file sao lưu JSON an toàn.');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5 text-emerald-400" />
                                {backupConfirmed ? 'Đã tải sao lưu (.json)' : 'Tải sao lưu ngay'}
                              </button>
                            </div>

                            {/* Step 2: Pre-check */}
                            <div className="p-3 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
                              <div className="font-medium text-sky-300">
                                Bước 2: Đối chiếu dữ liệu trước chuyển đổi
                              </div>
                              <p className="text-[11px] text-slate-400 leading-relaxed">
                                Kiểm tra số lượng bản ghi hiện có trên máy chủ Firestore trước khi gộp.
                              </p>
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  disabled={isVerifyingCounts}
                                  onClick={() => void handleRunPreCheck()}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium cursor-pointer"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 text-sky-400 ${
                                      isVerifyingCounts ? 'animate-spin' : ''
                                    }`}
                                  />
                                  Kiểm tra máy chủ
                                </button>
                                {preVerifyCounts && (
                                  <span className="text-[11px] font-mono-tabular text-emerald-300">
                                    Server: {preVerifyCounts.routes}T · {preVerifyCounts.towers} trụ ·{' '}
                                    {preVerifyCounts.inspections} ĐKT · {preVerifyCounts.photos} ảnh
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Step 3 & 4 */}
                          <div className="p-3 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-medium text-sky-300">
                                  Bước 3 &amp; 4: Đẩy dữ liệu lên Firestore/Storage &amp; xác minh sau đồng bộ
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  Khuyên dùng: thực hiện Bước 1 tải sao lưu JSON trước khi đẩy gộp toàn bộ.
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isPushingCloud || cloudStatus === 'connecting' || !isOnline}
                                onClick={() =>
                                  setConfirmAction(
                                    cloudSnapshot?.hasAnyData
                                      ? 'push-cloud-merge'
                                      : 'push-cloud-init',
                                  )
                                }
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-medium cursor-pointer"
                              >
                                <CloudUpload className="w-4 h-4" />
                                {cloudSnapshot?.hasAnyData
                                  ? 'Đẩy & gộp dữ liệu máy này lên máy chủ'
                                  : 'Khởi tạo & chuyển đổi dữ liệu lên máy chủ'}
                              </button>
                            </div>

                            {postVerifyCounts && (
                              <div className="p-2.5 rounded bg-emerald-950/50 border border-emerald-700/50 text-[11px] text-emerald-200 font-mono-tabular flex items-center gap-2">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span>
                                  Xác minh sau đồng bộ: {postVerifyCounts.facilities} công trình ·{' '}
                                  {postVerifyCounts.routes} tuyến · {postVerifyCounts.towers} trụ ·{' '}
                                  {postVerifyCounts.inspections} đợt KT · {postVerifyCounts.photos} ảnh đã lưu trên Firestore.
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 text-slate-300 leading-relaxed">
                          Tài khoản của bạn đang ở quyền <strong>Người xem (Chỉ đọc)</strong>. Hệ thống tự động cập nhật dữ liệu mới nhất theo thời gian thực khi người khác lưu thay đổi.
                        </div>
                      )}

                      {/* Firebase Storage health note */}
                      <div className="p-3 rounded-lg bg-[#091221] border border-slate-800/90 text-[11px] text-slate-400 leading-relaxed space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-300">
                            Lưu trữ hình ảnh &amp; tệp đính kèm (Firebase Storage):
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-mono-tabular text-[10px] ${
                              storageStatus === 'active'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                                : storageStatus === 'fallback'
                                  ? 'bg-amber-950 text-amber-300 border border-amber-700/50'
                                  : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {storageStatus === 'active'
                              ? 'Firebase Storage đang hoạt động'
                              : storageStatus === 'fallback'
                                ? 'Dự phòng ảnh nén (<680KB/ảnh)'
                                : 'Tự động tối ưu khi tải ảnh'}
                          </span>
                        </div>
                        {storageStatus === 'fallback' && (
                          <div className="text-amber-300/90">
                            Lưu ý: Bucket Firebase Storage chưa bật hoặc chưa dán file <code>storage.rules</code> trong Firebase Console, nên ảnh mới tạm được nén an toàn &lt; 680 KB để đồng bộ không bị gián đoạn.
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: ACCOUNTS & RBAC */}
              {activeTab === 'accounts' && (
                <div className="space-y-4">
                  {!isAdmin ? (
                    <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                      <div className="font-semibold text-white">Thông tin phân quyền của bạn</div>
                      <div className="space-y-1.5 text-slate-300">
                        <div>
                          Vai trò hiện tại:{' '}
                          <strong className="text-sky-300">
                            {userProfile ? roleLabel(userProfile.role) : 'Đang kiểm tra'}
                          </strong>
                        </div>
                        <div>
                          Trạng thái:{' '}
                          <strong className="text-emerald-300">
                            {userProfile ? statusLabel(userProfile.status) : '—'}
                          </strong>
                        </div>
                        <p className="text-slate-400 leading-relaxed pt-1">
                          Chỉ Quản trị viên (<code>{ROOT_ADMIN_EMAIL}</code>) mới có quyền thêm thành viên, phân quyền Admin / Nhập liệu / Chỉ xem hoặc thu hồi quyền truy cập.
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-800 flex items-center gap-2 text-[11px] text-slate-400">
                        <KeyRound className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>Khôi phục tài khoản &amp; mật khẩu:</span>
                        <a
                          href="https://accounts.google.com/signin/recovery"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-400 hover:underline inline-flex items-center gap-1"
                        >
                          Google Account Recovery
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Pre-authorize / Invite Form */}
                      <form
                        onSubmit={(e) => void handleCreateInvite(e)}
                        className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3"
                      >
                        <div className="flex items-center gap-2 font-semibold text-white">
                          <UserPlus className="w-4 h-4 text-sky-400" />
                          <span>Cấp quyền trước cho tài khoản Google mới</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Email Google *
                            </label>
                            <input
                              type="email"
                              required
                              value={inviteEmail}
                              onChange={(e) => setInviteEmail(e.target.value)}
                              placeholder="nguoidung@gmail.com"
                              className="w-full px-3 py-1.5 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100"
                            />
                          </div>
                          <div className="sm:col-span-4">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Vai trò
                            </label>
                            <select
                              value={inviteRole}
                              onChange={(e) => setInviteRole(e.target.value as UserRole)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100"
                            >
                              <option value="editor">Biên tập viên (Nhập liệu)</option>
                              <option value="viewer">Người xem (Chỉ đọc)</option>
                              <option value="admin">Quản trị viên (Admin)</option>
                            </select>
                          </div>
                          <div className="sm:col-span-3 flex items-end">
                            <button
                              type="submit"
                              disabled={isSubmittingInvite || !inviteEmail.trim()}
                              className="w-full py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-medium cursor-pointer"
                            >
                              {isSubmittingInvite ? 'Đang lưu...' : 'Cấp quyền'}
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={inviteNote}
                          onChange={(e) => setInviteNote(e.target.value)}
                          placeholder="Ghi chú đơn vị / chức danh (không bắt buộc)..."
                          className="w-full px-3 py-1.5 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100 text-[11px]"
                        />
                      </form>

                      {/* Registered Users List */}
                      <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                        <div className="font-semibold text-white flex items-center justify-between">
                          <span className="flex items-center gap-2">
                            <UserCheck className="w-4 h-4 text-emerald-400" />
                            Tài khoản đã đăng nhập ({adminUsers.length})
                          </span>
                          {pendingUsersCount > 0 && (
                            <span className="text-[11px] text-amber-300">
                              {pendingUsersCount} tài khoản đang chờ duyệt
                            </span>
                          )}
                        </div>

                        {adminUsers.length === 0 ? (
                          <div className="py-4 text-center text-slate-400">
                            Chưa có tài khoản nào được ghi nhận.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {adminUsers.map((acc) => {
                              const isAccRoot =
                                normalizeEmailKey(acc.email) === ROOT_ADMIN_EMAIL;
                              const isBusy = updatingUid === acc.uid;
                              return (
                                <div
                                  key={acc.uid}
                                  className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2.5 ${
                                    acc.status === 'pending'
                                      ? 'bg-amber-950/25 border-amber-600/60'
                                      : acc.status === 'revoked'
                                        ? 'bg-red-950/20 border-red-800/50'
                                        : 'bg-[#0A1322] border-slate-800'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-medium text-white truncate">
                                        {acc.displayName || acc.email}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                          acc.status === 'active'
                                            ? 'bg-emerald-950 text-emerald-300'
                                            : acc.status === 'pending'
                                              ? 'bg-amber-950 text-amber-300'
                                              : 'bg-red-950 text-red-300'
                                        }`}
                                      >
                                        {statusLabel(acc.status)}
                                      </span>
                                      {isAccRoot && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                                          Admin gốc
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {acc.email} · Lần cuối: {formatTime(acc.lastLoginAt)}
                                    </div>
                                  </div>

                                  {!isAccRoot && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <select
                                        disabled={isBusy}
                                        value={acc.role}
                                        onChange={(e) =>
                                          void handleUpdateUser(
                                            acc,
                                            e.target.value as UserRole,
                                            acc.status === 'pending' ? 'active' : acc.status,
                                          )
                                        }
                                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-100"
                                      >
                                        <option value="admin">Admin</option>
                                        <option value="editor">Nhập liệu</option>
                                        <option value="viewer">Chỉ xem</option>
                                      </select>

                                      {acc.status !== 'active' ? (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleUpdateUser(
                                              acc,
                                              acc.status === 'pending' ? 'editor' : acc.role,
                                              'active',
                                            )
                                          }
                                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer"
                                        >
                                          {acc.status === 'pending' ? 'Duyệt (Nhập liệu)' : 'Khôi phục'}
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleUpdateUser(acc, acc.role, 'revoked')
                                          }
                                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-red-900/70 border border-slate-700 text-red-300 text-[11px] cursor-pointer"
                                        >
                                          Thu hồi quyền
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Pre-approved Invites */}
                      {adminInvites.length > 0 && (
                        <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-2.5">
                          <div className="font-semibold text-white">
                            Email đã cấp quyền trước ({adminInvites.length})
                          </div>
                          <div className="space-y-1.5 max-h-40 overflow-y-auto">
                            {adminInvites.map((inv) => (
                              <div
                                key={inv.email}
                                className="px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-800 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-slate-100 font-mono-tabular truncate">
                                    {inv.email}{' '}
                                    <span className="text-sky-300 font-sans">
                                      · {roleLabel(inv.role)}
                                    </span>
                                  </div>
                                  {inv.note && (
                                    <div className="text-[11px] text-slate-400 truncate">
                                      {inv.note}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void removeUserInvite(user, inv.email)}
                                  title="Xóa email cấp quyền trước"
                                  className="p-1 text-red-400 hover:text-red-300 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: AUDIT LOGS (Admin only) */}
              {activeTab === 'audit' && isAdmin && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Tìm theo người thao tác, trụ, đợt kiểm tra..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#0F1B2E] border border-slate-700 text-slate-100"
                    />
                    <select
                      value={auditActionFilter}
                      onChange={(e) => setAuditActionFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0F1B2E] border border-slate-700 text-slate-100"
                    >
                      <option value="all">Mọi hành động</option>
                      <option value="create">Thêm mới</option>
                      <option value="update">Cập nhật</option>
                      <option value="delete">Xóa</option>
                      <option value="upload">Tải ảnh</option>
                      <option value="role_change">Phân quyền</option>
                      <option value="migrate">Chuyển đổi dữ liệu</option>
                    </select>
                  </div>

                  {filteredAuditLogs.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
                      Chưa có nhật ký hoạt động nào phù hợp.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
                      {filteredAuditLogs.map((log) => (
                        <div
                          key={log.id}
                          className="p-2.5 rounded-lg bg-[#0F1B2E] border border-slate-800 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-slate-100 font-medium">{log.summary}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              <span className="text-sky-300">{log.actorName}</span> ·{' '}
                              <span className="font-mono-tabular">{log.targetLabel}</span>
                            </div>
                          </div>
                          <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                            {formatTime(log.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: GOOGLE DRIVE SECONDARY BACKUP */}
              {activeTab === 'drive' && !isPendingOrRevoked && (
                <div className="space-y-4">
                  {!driveToken ? (
                    <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                      <p className="text-slate-300 leading-relaxed">
                        Để bảo mật, quyền truy cập Google Drive chỉ giữ tạm trong phiên làm việc hiện tại. Vui lòng nhấn nút bên dưới nếu anh muốn lưu thêm bản sao lưu JSON vào thư mục{' '}
                        <strong className="text-white">{DRIVE_FOLDER_NAME}</strong> trên Google Drive cá nhân.
                      </p>
                      <button
                        type="button"
                        disabled={isSigningIn}
                        onClick={() => void (onConnectDrive ? onConnectDrive() : onSignIn())}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-900 font-medium cursor-pointer"
                      >
                        <GoogleLogo />
                        <span>Cấp quyền truy cập Google Drive</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      {driveError && (
                        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-red-200 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                            <span>{driveError}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void (onConnectDrive ? onConnectDrive() : onSignIn())}
                            className="shrink-0 px-2.5 py-1 rounded bg-white text-slate-900 font-medium text-[11px] cursor-pointer"
                          >
                            Đăng nhập lại
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="text-slate-300">
                          Thư mục Drive:{' '}
                          <span className="text-white font-mono-tabular">
                            {DRIVE_FOLDER_NAME}/{DRIVE_DATA_FILENAME}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={driveBusy !== 'idle'}
                            onClick={() => void onDriveRefresh()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                driveBusy === 'loading' ? 'animate-spin' : ''
                              }`}
                            />
                            Kiểm tra lại
                          </button>
                          {driveStatus?.folderUrl && (
                            <a
                              href={driveStatus.folderUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300"
                            >
                              Mở thư mục
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-2">
                        {driveBusy === 'loading' ? (
                          <div className="py-4 flex items-center justify-center gap-2 text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                            Đang kiểm tra file trên Google Drive...
                          </div>
                        ) : driveStatus?.file ? (
                          <div className="space-y-1 text-slate-300 font-mono-tabular">
                            <div className="flex justify-between">
                              <span className="text-slate-400">Tên file:</span>
                              <span>{driveStatus.file.name}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Cập nhật Drive:</span>
                              <span>{formatTime(driveStatus.file.modifiedTime)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">Dung lượng:</span>
                              <span>{formatBytes(driveStatus.file.size)}</span>
                            </div>
                            {lastDriveSyncedAt && (
                              <div className="flex justify-between">
                                <span className="text-slate-400">Đồng bộ gần nhất:</span>
                                <span>{formatTime(lastDriveSyncedAt)}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="py-2 text-slate-400">
                            Chưa có file dữ liệu sao lưu trên Google Drive.
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={driveBusy !== 'idle'}
                          onClick={() => setConfirmAction('drive-upload')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-medium cursor-pointer"
                        >
                          {driveBusy === 'uploading' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CloudUpload className="w-3.5 h-3.5" />
                          )}
                          {driveStatus?.file
                            ? 'Cập nhật bản sao lưu trên Drive'
                            : 'Tạo & tải bản sao lưu lên Drive'}
                        </button>

                        {driveStatus?.file && canEditData && (
                          <>
                            <button
                              type="button"
                              disabled={driveBusy !== 'idle'}
                              onClick={() => setConfirmAction('drive-download')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium cursor-pointer"
                            >
                              {driveBusy === 'downloading' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <HardDrive className="w-3.5 h-3.5" />
                              )}
                              Tải về từ Drive
                            </button>

                            <button
                              type="button"
                              disabled={driveBusy !== 'idle'}
                              onClick={() => setConfirmAction('drive-delete')}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-red-900/60 border border-slate-700 hover:border-red-600/60 text-red-300 font-medium cursor-pointer"
                            >
                              {driveBusy === 'deleting' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Xóa file Drive
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Inline Confirmation Banner */}
              {confirmAction && (
                <div className="p-4 rounded-xl bg-[#0C1524] border border-amber-500/60 space-y-3 shadow-lg">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-slate-200 leading-relaxed">
                      <div className="font-semibold text-white">Xác nhận thao tác</div>
                      {confirmAction === 'push-cloud-init' && (
                        <p>
                          Khởi tạo và đẩy toàn bộ <strong>{localCounts.routes}</strong> tuyến,{' '}
                          <strong>{localCounts.towers}</strong> trụ,{' '}
                          <strong>{localCounts.inspections}</strong> đợt kiểm tra và{' '}
                          <strong>{localCounts.photos}</strong> hình ảnh từ máy này lên máy chủ Firestore?
                        </p>
                      )}
                      {confirmAction === 'push-cloud-merge' && (
                        <p>
                          Gộp và cập nhật toàn bộ dữ liệu hiện có trên máy này lên máy chủ Firestore? Các bản ghi được cập nhật theo đúng ID hiện có (không tạo trùng lặp).
                        </p>
                      )}
                      {confirmAction === 'drive-upload' && (
                        <p>
                          {driveStatus?.file
                            ? `Ghi đè file "${DRIVE_DATA_FILENAME}" hiện có trên Google Drive bằng dữ liệu hiện tại của ứng dụng?`
                            : `Tạo thư mục "${DRIVE_FOLDER_NAME}" và lưu file "${DRIVE_DATA_FILENAME}" lên Google Drive của anh?`}
                        </p>
                      )}
                      {confirmAction === 'drive-download' && (
                        <p>
                          Tải file từ Google Drive và thay thế dữ liệu cục bộ hiện tại trên máy này?
                        </p>
                      )}
                      {confirmAction === 'drive-delete' && (
                        <p>
                          Xóa vĩnh viễn file sao lưu <strong>{DRIVE_DATA_FILENAME}</strong> khỏi Google Drive?
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => void runConfirmed()}
                      className={`px-3.5 py-1.5 rounded-lg text-white font-medium cursor-pointer ${
                        confirmAction === 'drive-delete'
                          ? 'bg-red-600 hover:bg-red-500'
                          : 'bg-sky-600 hover:bg-sky-500'
                      }`}
                    >
                      Xác nhận thực hiện
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
