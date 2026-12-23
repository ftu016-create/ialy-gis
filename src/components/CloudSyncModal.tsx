import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  ExternalLink,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { GisDataset } from '../types/gis';
import { CloudSyncSnapshot } from '../utils/firestoreSync';
import {
  DRIVE_DATA_FILENAME,
  DRIVE_FOLDER_NAME,
  DriveFolderStatus,
} from '../utils/googleDriveSync';

interface CloudSyncModalProps {
  dataset: GisDataset;
  user: User | null;
  driveToken: string | null;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  authError: string | null;
  unauthorizedDomain: string | null;
  // Firestore real-time state
  cloudStatus: 'disconnected' | 'connecting' | 'synced' | 'syncing' | 'empty' | 'error';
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
  onSignOut: () => Promise<void>;
  onDriveRefresh: () => Promise<void>;
  onDriveUpload: () => Promise<void>;
  onDriveDownload: () => Promise<void>;
  onDriveDelete: () => Promise<void>;
  onClose: () => void;
}

type ModalTab = 'live' | 'drive';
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

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  dataset,
  user,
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
  onSignOut,
  onDriveRefresh,
  onDriveUpload,
  onDriveDownload,
  onDriveDelete,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('live');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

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

  const runConfirmed = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    setActionNotice(null);
    if (action === 'push-cloud-init' || action === 'push-cloud-merge') {
      await onPushLocalToCloud();
      setActionNotice('Đã đẩy dữ liệu lên đám mây dùng chung. Tất cả các máy đang mở sẽ tự động cập nhật.');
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

  const statusBadge = () => {
    if (!user) {
      return (
        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] text-slate-300">
          Chế độ cục bộ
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
          Đang đồng bộ...
        </span>
      );
    }
    if (cloudStatus === 'synced') {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-600/50 text-[11px] text-emerald-300 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          Đồng bộ trực tiếp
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
        Lỗi kết nối
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#0A1322] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 className="text-base font-semibold text-white truncate">
              Đồng bộ đám mây đa máy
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
        <div className="px-5 pt-3 border-b border-slate-800 flex items-center gap-2 bg-[#080F1C]">
          <button
            type="button"
            onClick={() => {
              setActiveTab('live');
              setConfirmAction(null);
            }}
            className={`px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'live'
                ? 'border-sky-400 text-white bg-[#0A1322]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Đồng bộ trực tiếp (Nhiều người)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('drive');
              setConfirmAction(null);
            }}
            className={`px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'drive'
                ? 'border-emerald-400 text-white bg-[#0A1322]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            Sao lưu Google Drive
            {hasUnsyncedDriveChanges && driveStatus?.file && (
              <span className="w-2 h-2 rounded-full bg-amber-400" title="Có thay đổi chưa sao lưu lên Drive" />
            )}
          </button>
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
                  <div>
                    1. Sao chép tên miền hiện tại của ứng dụng:
                  </div>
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
                    2. Mở cài đặt Firebase Authentication → mục <strong>Authorized domains</strong> → nhấn <strong>Add domain</strong> và dán tên miền vừa chép (chỉ cần làm 1 lần cho cả hệ thống).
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

          {isCheckingAuth ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
              <span>Đang kiểm tra phiên đăng nhập...</span>
            </div>
          ) : !user ? (
            <div className="py-6 px-5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-4 text-center">
              <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center mx-auto">
                <Users className="w-6 h-6 text-sky-400" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-sm font-semibold text-white">
                  Đăng nhập Google để bật đồng bộ nhiều máy trực tiếp
                </h3>
                <p className="text-slate-300 leading-relaxed">
                  Mọi người dùng bất kỳ tài khoản Google nào cũng có thể xem, cập nhật hồ sơ trụ, lập đợt kiểm tra và đính kèm hình ảnh trên nhiều máy khác nhau — thay đổi tự động hiện ngay trên tất cả các máy theo thời gian thực.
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
              <p className="text-[11px] text-slate-400">
                Hiện tại anh vẫn xem và chỉnh sửa bình thường trên bộ nhớ cục bộ của máy này.
              </p>
            </div>
          ) : (
            <>
              {/* Account header */}
              <div className="px-3.5 py-2.5 rounded-lg bg-[#0F1B2E] border border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="text-white font-medium truncate">
                    {user.displayName || 'Tài khoản Google'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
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

              {activeTab === 'live' ? (
                <div className="space-y-4">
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
                      <div className="font-semibold text-white">Máy này (cục bộ)</div>
                      <div className="space-y-1 text-slate-300 font-mono-tabular">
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
                      <div className="font-semibold text-sky-300">Đám mây dùng chung (Real-time)</div>
                      {cloudStatus === 'connecting' ? (
                        <div className="py-5 flex items-center justify-center gap-2 text-slate-400">
                          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                          Đang tải dữ liệu chung...
                        </div>
                      ) : !cloudSnapshot?.hasAnyData ? (
                        <div className="py-3 text-amber-200/90 leading-relaxed">
                          Chưa có dữ liệu trên đám mây dùng chung. Hãy nhấn nút bên dưới để khởi tạo từ dữ liệu máy này.
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1 text-slate-300 font-mono-tabular">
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
                            <div>Cập nhật: {formatTime(cloudUpdatedAt)}</div>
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

                  {/* Action Box */}
                  {!cloudSnapshot?.hasAnyData ? (
                    <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-600/40 space-y-3">
                      <p className="text-slate-200 leading-relaxed">
                        Chỉ cần đẩy dữ liệu từ máy đầu tiên có đầy đủ đợt kiểm tra lên đám mây. Ngay sau đó, bất kỳ máy nào khác đăng nhập vào ứng dụng sẽ tự động nhận toàn bộ dữ liệu và đồng bộ trực tiếp hai chiều.
                      </p>
                      <button
                        type="button"
                        disabled={isPushingCloud || cloudStatus === 'connecting'}
                        onClick={() => setConfirmAction('push-cloud-init')}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-medium cursor-pointer"
                      >
                        <CloudUpload className="w-4 h-4" />
                        Khởi tạo & đẩy dữ liệu máy này lên đám mây
                      </button>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-700/40 space-y-3">
                      <div className="flex items-start gap-2 text-emerald-200 leading-relaxed">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                        <span>
                          Chế độ đồng bộ trực tiếp đang hoạt động. Mọi thay đổi về hồ sơ trụ, tuyến, đợt kiểm tra và hình ảnh đều được lưu riêng từng mục nên nhiều người sửa cùng lúc trên nhiều máy vẫn không ghi đè lẫn nhau.
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isPushingCloud}
                        onClick={() => setConfirmAction('push-cloud-merge')}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-medium cursor-pointer"
                      >
                        <CloudUpload className="w-3.5 h-3.5 text-sky-400" />
                        Đẩy dữ liệu hiện có trên máy này lên đám mây (gộp cập nhật)
                      </button>
                    </div>
                  )}

                  <div className="text-[11px] text-slate-400 leading-relaxed">
                    Lưu ý: Hình ảnh đính kèm được tự động tối ưu dung lượng khi tải lên để hiển thị nhanh trên mọi thiết bị và vẫn sắc nét khi xuất file Word.
                  </div>
                </div>
              ) : (
                /* Google Drive secondary tab */
                <div className="space-y-4">
                  {!driveToken ? (
                    <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                      <p className="text-slate-300 leading-relaxed">
                        Để bảo mật, quyền truy cập Google Drive chỉ giữ tạm trong phiên làm việc hiện tại. Vui lòng nhấn nút bên dưới nếu anh muốn lưu thêm bản sao lưu JSON vào thư mục <strong className="text-white">{DRIVE_FOLDER_NAME}</strong> trên Google Drive cá nhân.
                      </p>
                      <button
                        type="button"
                        disabled={isSigningIn}
                        onClick={() => void onSignIn()}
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
                            onClick={() => void onSignIn()}
                            className="shrink-0 px-2.5 py-1 rounded bg-white text-slate-900 font-medium text-[11px] cursor-pointer"
                          >
                            Đăng nhập lại
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="text-slate-300">
                          Thư mục Drive: <span className="text-white font-mono-tabular">{DRIVE_FOLDER_NAME}/{DRIVE_DATA_FILENAME}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={driveBusy !== 'idle'}
                            onClick={() => void onDriveRefresh()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${driveBusy === 'loading' ? 'animate-spin' : ''}`} />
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
                          {driveStatus?.file ? 'Cập nhật bản sao lưu trên Drive' : 'Tạo & tải bản sao lưu lên Drive'}
                        </button>

                        {driveStatus?.file && (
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

              {/* Inline Confirmation Banner (replaces window.confirm) */}
              {confirmAction && (
                <div className="p-4 rounded-xl bg-[#0C1524] border border-amber-500/60 space-y-3 shadow-lg">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-slate-200 leading-relaxed">
                      <div className="font-semibold text-white">Xác nhận thao tác</div>
                      {confirmAction === 'push-cloud-init' && (
                        <p>
                          Đẩy toàn bộ <strong>{localCounts.routes}</strong> tuyến, <strong>{localCounts.towers}</strong> trụ, <strong>{localCounts.inspections}</strong> đợt kiểm tra và <strong>{localCounts.photos}</strong> hình ảnh từ máy này lên đám mây dùng chung?
                        </p>
                      )}
                      {confirmAction === 'push-cloud-merge' && (
                        <p>
                          Gộp và cập nhật toàn bộ dữ liệu hiện có trên máy này lên đám mây dùng chung? Các mục trùng mã sẽ được cập nhật theo dữ liệu máy này và đồng bộ ngay tới mọi máy khác.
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
                          Tải file từ Google Drive và thay thế toàn bộ dữ liệu cục bộ hiện tại trên máy này?
                        </p>
                      )}
                      {confirmAction === 'drive-delete' && (
                        <p>
                          Xóa vĩnh viễn file sao lưu <strong>{DRIVE_DATA_FILENAME}</strong> khỏi Google Drive? (Dữ liệu đang chạy trên đám mây dùng chung và trên máy này vẫn giữ nguyên.)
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
