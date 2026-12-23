import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, Loader2, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { createInitialDataset } from './data/initialData';
import {
  AlertHandlingState,
  AlertRuleConfig,
  AppUserProfile,
  Facility,
  GisDataset,
  LayerVisibility,
  PowerLineRoute,
  RouteDetailTab,
  Tower,
  TowerDetailTab,
  TowerStatus,
} from './types/gis';
import { User } from 'firebase/auth';
import {
  loadDataset,
  loadLocalAlertConfig,
  loadLocalAlertStates,
  migrateDatasetIfNeeded,
  resetDatasetToInitial,
  saveDataset,
  saveLocalAlertConfig,
  saveLocalAlertStates,
} from './utils/storage';
import {
  clearCachedToken,
  connectGoogleDrive,
  googleSignIn,
  initAuth,
  logout,
} from './utils/googleAuth';
import {
  CloudExistingIds,
  CloudSyncSnapshot,
  ensureUserProfileAndSubscribe,
  normalizeEmailKey,
  pushFullDatasetToCloud,
  ROOT_ADMIN_EMAIL,
  saveAlertConfigToCloud,
  subscribeToAlertConfigAndStates,
  subscribeToPendingUsersCount,
  subscribeToSharedWorkspace,
  syncDatasetDeltaToCloud,
  upsertAlertHandlingStateToCloud,
  writeAuditLog,
} from './utils/firestoreSync';
import {
  deleteDriveFile,
  downloadDatasetFromDrive,
  DriveApiError,
  DriveFolderStatus,
  getDriveSyncStatus,
  uploadDatasetToDrive,
} from './utils/googleDriveSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar, TopBarCloudStatus } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { GisMapViewport } from './components/GisMapViewport';
import { RightDetailPanel } from './components/RightDetailPanel';
import { TowerContextMenu } from './components/TowerContextMenu';
import { RouteContextMenu } from './components/RouteContextMenu';
import { DataManagerModal } from './components/DataManagerModal';
import { InspectionManagerModal } from './components/InspectionManagerModal';
import { CloudSyncModal } from './components/CloudSyncModal';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { ImageLightbox } from './components/ImageLightbox';

function AppContent() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [dataset, setDataset] = useState<GisDataset>(() => createInitialDataset());
  const [hydrated, setHydrated] = useState(false);

  // UI panels & modals
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [dataModalState, setDataModalState] = useState<{
    open: boolean;
    section: 'towers' | 'routes' | 'facilities';
    showAddTower: boolean;
    showAddRoute: boolean;
  }>({ open: false, section: 'towers', showAddTower: false, showAddRoute: false });
  const [inspectionModalState, setInspectionModalState] = useState<{
    open: boolean;
    initialTarget: { kind: 'route' | 'tower'; id: string } | null;
  }>({ open: false, initialTarget: null });
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);

  // Contextual Inspection Anomaly Alert Config & Handling History (separate from GisDataset)
  const [alertConfig, setAlertConfig] = useState<AlertRuleConfig>(() => loadLocalAlertConfig());
  const [alertStates, setAlertStates] = useState<Record<string, AlertHandlingState>>(() =>
    loadLocalAlertStates(),
  );

  // Auth & Real-time Cloud Sync state
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<AppUserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);

  const [cloudStatus, setCloudStatus] = useState<TopBarCloudStatus>('disconnected');
  const [cloudSnapshot, setCloudSnapshot] = useState<CloudSyncSnapshot | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudProgressLabel, setCloudProgressLabel] = useState<string | null>(null);
  const [isPushingCloud, setIsPushingCloud] = useState(false);
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);
  const prevPendingApprovalRef = useRef(0);

  const cloudExistingIdsRef = useRef<CloudExistingIds>({
    workspaceExists: false,
    facilities: new Set(),
    routes: new Set(),
    towers: new Set(),
    inspections: new Set(),
    photos: new Set(),
    photoStoragePaths: new Map(),
  });
  const datasetRef = useRef<GisDataset>(dataset);
  const pendingWritesRef = useRef(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const isPushingCloudRef = useRef(false);
  const hasLoadedFirstSnapshotRef = useRef(false);
  const cloudInitializedRef = useRef(false);
  const lastRemoteSummaryRef = useRef<string | null>(null);
  const latestCloudSnapshotRef = useRef<CloudSyncSnapshot | null>(null);
  const migratedV7SyncedRef = useRef(false);

  // Optional Google Drive Backup state
  const [driveStatus, setDriveStatus] = useState<DriveFolderStatus | null>(null);
  const [driveBusy, setDriveBusy] = useState<
    'idle' | 'loading' | 'uploading' | 'downloading' | 'deleting'
  >('idle');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [hasUnsyncedDriveChanges, setHasUnsyncedDriveChanges] = useState(false);
  const [lastDriveSyncedAt, setLastDriveSyncedAt] = useState<string | null>(null);

  // Map layer & route visibility
  const [visibleFacilities, setVisibleFacilities] = useState(true);
  const [visibleRouteIds, setVisibleRouteIds] = useState<Set<string>>(
    () => new Set(dataset.routes.map((r) => r.id)),
  );
  const [layerVisibility, setLayerVisibility] = useState<LayerVisibility>({
    facilities: true,
    towers: true,
    powerLines: true,
    towerLabels: true,
  });

  // Selection state
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedTowerId, setSelectedTowerId] = useState<string | null>(null);
  const [activeTowerTab, setActiveTowerTab] = useState<TowerDetailTab>('basic');
  const [activeRouteTab, setActiveRouteTab] = useState<RouteDetailTab>('basic');
  const [startEditMode, setStartEditMode] = useState(false);

  // Map camera flyTo trigger
  const [flyToRequest, setFlyToRequest] = useState<{
    type: 'all' | 'point' | 'route';
    lat?: number;
    lon?: number;
    zoom?: number;
    routeId?: string;
    nonce: number;
  } | null>(null);

  // Context menus & delete confirm modals
  const [contextMenu, setContextMenu] = useState<{
    tower: Tower;
    x: number;
    y: number;
  } | null>(null);
  const [routeContextMenu, setRouteContextMenu] = useState<{
    route: PowerLineRoute;
    x: number;
    y: number;
  } | null>(null);
  const [deleteConfirmTower, setDeleteConfirmTower] = useState<Tower | null>(null);
  const [deleteConfirmRoute, setDeleteConfirmRoute] = useState<PowerLineRoute | null>(null);

  // Pick coordinate on map mode
  const [pickingTower, setPickingTower] = useState<Tower | null>(null);

  // Lightbox
  const [lightbox, setLightbox] = useState<{
    src: string;
    caption?: string;
    capturedAt?: string;
  } | null>(null);

  // Toast notice
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  }, []);

  // Load persisted data from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadDataset()
      .then((loaded) => {
        if (!active) return;
        setDataset(loaded);
        setVisibleRouteIds(new Set(loaded.routes.map((r) => r.id)));
        setHydrated(true);
      })
      .catch(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep latest dataset ref synced for async delta writes
  useEffect(() => {
    datasetRef.current = dataset;
  }, [dataset]);

  // Track browser network connectivity for offline/sync status reporting
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setCloudStatus((curr) =>
        curr === 'offline'
          ? pendingWritesRef.current > 0
            ? 'syncing'
            : 'synced'
          : curr,
      );
    };
    const handleOffline = () => {
      setIsOnline(false);
      setCloudStatus((curr) =>
        curr === 'synced' || curr === 'syncing' ? 'offline' : curr,
      );
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Listen to Firebase Auth state (persists user across reloads; Drive token remains memory-only)
  useEffect(() => {
    const unsubscribe = initAuth((user, token) => {
      setCloudUser(user);
      setDriveToken(token);
      setIsCheckingAuth(false);
      if (!user) {
        setUserProfile(null);
        setProfileError(null);
        setCloudStatus('disconnected');
        setCloudSnapshot(null);
        setCloudError(null);
        setDriveStatus(null);
        setDriveError(null);
        hasLoadedFirstSnapshotRef.current = false;
        cloudInitializedRef.current = false;
        migratedV7SyncedRef.current = false;
      }
    });
    return () => unsubscribe();
  }, []);

  // Derive RBAC role & access status from Firebase user + /users/{uid} profile
  const cloudUserId = cloudUser?.uid ?? null;
  const cloudEmailVerified = cloudUser?.emailVerified ?? false;
  const isSignedIn = Boolean(cloudUser && cloudEmailVerified);
  const isRootAdmin =
    isSignedIn && normalizeEmailKey(cloudUser?.email ?? '') === ROOT_ADMIN_EMAIL;
  const userRole = isSignedIn
    ? isRootAdmin
      ? 'admin'
      : userProfile?.role ?? null
    : null;
  const isAccountActive =
    !isSignedIn || isRootAdmin || userProfile?.status === 'active';
  const isPendingApproval =
    isSignedIn && !isRootAdmin && userProfile?.status === 'pending';
  const isRevoked =
    isSignedIn && !isRootAdmin && userProfile?.status === 'revoked';
  const isWaitingProfile =
    isSignedIn && !isRootAdmin && userProfile === null && !profileError;
  const isAdmin =
    isSignedIn &&
    (isRootAdmin || (userProfile?.status === 'active' && userProfile.role === 'admin'));
  const canEdit =
    !isSignedIn ||
    isAdmin ||
    (userProfile?.status === 'active' && userProfile?.role === 'editor');
  const canDeleteInfra = !isSignedIn || isAdmin;
  const canRestore = !isSignedIn || isAdmin;

  // Bootstrap and subscribe to /users/{uid} profile when signed in
  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified) {
      setUserProfile(null);
      setProfileError(null);
      return;
    }

    const unsubscribe = ensureUserProfileAndSubscribe(
      cloudUser,
      (profile) => {
        setUserProfile(profile);
        setProfileError(null);
      },
      (errMsg) => {
        setProfileError(errMsg);
      },
    );

    return () => unsubscribe();
  }, [cloudUser]);

  // Reflect pending/revoked access state in cloudStatus cleanly
  useEffect(() => {
    if (!isSignedIn) return;
    if (isPendingApproval) {
      setCloudStatus('pending-approval');
    } else if (isRevoked) {
      setCloudStatus('revoked');
    }
  }, [isSignedIn, isPendingApproval, isRevoked]);

  // Subscribe to shared Firestore workspace in real time ONLY for active approved accounts
  const canSubscribeWorkspace = Boolean(
    cloudUserId &&
      cloudEmailVerified &&
      (isRootAdmin || userProfile?.status === 'active'),
  );

  // Notify Admin in real time when other Google accounts are waiting for approval
  useEffect(() => {
    if (!isAdmin || !isAccountActive) {
      setPendingApprovalCount(0);
      prevPendingApprovalRef.current = 0;
      return;
    }
    const unsub = subscribeToPendingUsersCount((count) => {
      setPendingApprovalCount(count);
      if (count > prevPendingApprovalRef.current) {
        showToast(
          `Có ${count} tài khoản khác đang chờ Admin duyệt để đồng bộ dữ liệu (mở Đồng bộ đám mây → Tài khoản & Phân quyền).`,
        );
      }
      prevPendingApprovalRef.current = count;
    });
    return () => unsub();
  }, [isAdmin, isAccountActive, showToast]);

  const applyCloudSnapshot = useCallback(
    (snapshot: CloudSyncSnapshot, currentUid: string | null) => {
      if (!snapshot.dataset) return;
      const { dataset: incoming } = migrateDatasetIfNeeded(snapshot.dataset);
      const prevRouteIds = new Set(datasetRef.current.routes.map((r) => r.id));
      setDataset(incoming);
      datasetRef.current = incoming;
      void saveDataset(incoming);
      setVisibleRouteIds((prev) => {
        const next = new Set(prev);
        let added = false;
        incoming.routes.forEach((r) => {
          if (!prevRouteIds.has(r.id) || prev.size === 0) {
            next.add(r.id);
            added = true;
          }
        });
        return added ? next : prev;
      });

      const editorUid = snapshot.meta?.lastEditedByUid;
      const summaryKey = `${editorUid}-${snapshot.meta?.serverUpdatedAt?.seconds ?? ''}-${snapshot.meta?.lastActionSummary ?? ''}`;
      if (
        hasLoadedFirstSnapshotRef.current &&
        editorUid &&
        currentUid &&
        editorUid !== currentUid &&
        summaryKey !== lastRemoteSummaryRef.current
      ) {
        lastRemoteSummaryRef.current = summaryKey;
        const editor = snapshot.meta?.lastEditedByName || 'Thành viên khác';
        showToast(
          `${editor} vừa cập nhật dữ liệu (${snapshot.meta?.lastActionSummary || 'đã đồng bộ'}).`,
        );
      } else if (!hasLoadedFirstSnapshotRef.current) {
        lastRemoteSummaryRef.current = summaryKey;
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (!canSubscribeWorkspace || !cloudUserId) return;

    setCloudStatus(isOnline ? 'connecting' : 'offline');
    setCloudError(null);
    hasLoadedFirstSnapshotRef.current = false;

    const unsubscribe = subscribeToSharedWorkspace(
      (snapshot) => {
        cloudExistingIdsRef.current = snapshot.existingIds;
        cloudInitializedRef.current = snapshot.hasAnyData;
        latestCloudSnapshotRef.current = snapshot;
        setCloudSnapshot(snapshot);
        setCloudError(null);

        if (!snapshot.hasAnyData) {
          setCloudStatus('empty');
          hasLoadedFirstSnapshotRef.current = true;
          return;
        }

        if (snapshot.dataset && !isPushingCloudRef.current && pendingWritesRef.current === 0) {
          applyCloudSnapshot(snapshot, cloudUserId);
        }

        hasLoadedFirstSnapshotRef.current = true;
        if (!navigator.onLine) {
          setCloudStatus('offline');
        } else if (snapshot.hasPendingWrites || pendingWritesRef.current > 0) {
          setCloudStatus('syncing');
        } else {
          setCloudStatus('synced');
        }
      },
      (errMsg) => {
        setCloudError(errMsg);
        setCloudStatus('error');
      },
    );

    return () => {
      unsubscribe();
    };
  }, [canSubscribeWorkspace, cloudUserId, isOnline, applyCloudSnapshot]);

  // One-time guarded cloud convergence when existing Firestore docs still carry pre-v7 OPY labels
  useEffect(() => {
    if (
      !cloudSnapshot ||
      !cloudSnapshot.hasAnyData ||
      !cloudSnapshot.dataset ||
      cloudSnapshot.hasPendingWrites ||
      cloudSnapshot.fromCache ||
      !canEdit ||
      !isAccountActive ||
      !cloudUser ||
      !cloudUser.emailVerified ||
      isPushingCloudRef.current ||
      migratedV7SyncedRef.current
    ) {
      return;
    }

    const migrated = migrateDatasetIfNeeded(cloudSnapshot.dataset);
    if (!migrated.changed) {
      migratedV7SyncedRef.current = true;
      return;
    }

    migratedV7SyncedRef.current = true;
    const rawCloudDataset = cloudSnapshot.dataset;
    const normalizedDataset = migrated.dataset;
    const userForWrite = cloudUser;

    pendingWritesRef.current += 1;
    setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
    writeQueueRef.current = writeQueueRef.current
      .then(async () => {
        await syncDatasetDeltaToCloud(
          rawCloudDataset,
          normalizedDataset,
          userForWrite,
          cloudExistingIdsRef.current,
        );
        setCloudError(null);
      })
      .catch(() => {
        // Non-fatal: local view & IndexedDB are already migrated cleanly
      })
      .finally(() => {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        setCloudStatus((curr) =>
          curr === 'error' ? 'error' : navigator.onLine ? 'synced' : 'offline',
        );
      });
  }, [cloudSnapshot, canEdit, isAccountActive, cloudUser]);

  // Real-time subscription for configurable alert rules & separate alert handling history
  useEffect(() => {
    if (!canSubscribeWorkspace || !cloudUserId) return;
    const unsubscribe = subscribeToAlertConfigAndStates(
      (nextConfig) => {
        setAlertConfig(nextConfig);
        saveLocalAlertConfig(nextConfig);
      },
      (nextStates) => {
        setAlertStates(nextStates);
        saveLocalAlertStates(nextStates);
      },
    );
    return () => unsubscribe();
  }, [canSubscribeWorkspace, cloudUserId]);

  const handleSaveAlertConfig = useCallback(
    (nextConfig: AlertRuleConfig) => {
      if (isSignedIn && !isAdmin) {
        showToast('Chỉ Quản trị viên (Admin) mới được sửa bộ từ khóa cảnh báo.');
        return;
      }
      setAlertConfig(nextConfig);
      saveLocalAlertConfig(nextConfig);
      if (cloudUser && cloudUser.emailVerified && isAdmin) {
        void saveAlertConfigToCloud(nextConfig, cloudUser).catch(() => {
          showToast('Không thể đồng bộ cấu hình cảnh báo lên đám mây.');
        });
      }
    },
    [isSignedIn, isAdmin, cloudUser, showToast],
  );

  const handleUpdateAlertState = useCallback(
    (nextState: AlertHandlingState) => {
      if (isSignedIn && !canEdit) {
        showToast('Tài khoản Chỉ xem không thể cập nhật trạng thái xử lý cảnh báo.');
        return;
      }
      setAlertStates((prev) => {
        const updated = { ...prev, [nextState.id]: nextState };
        saveLocalAlertStates(updated);
        return updated;
      });
      if (cloudUser && cloudUser.emailVerified && isAccountActive) {
        void upsertAlertHandlingStateToCloud(nextState, cloudUser).catch(() => {
          showToast('Không thể đồng bộ trạng thái xử lý cảnh báo lên đám mây.');
        });
      }
    },
    [isSignedIn, canEdit, cloudUser, isAccountActive, showToast],
  );

  // Persist dataset changes to IndexedDB AND enqueue real-time Firestore delta sync
  const persistDataset = useCallback(
    (updater: (prev: GisDataset) => GisDataset) => {
      if (isSignedIn && !canEdit) {
        showToast('Tài khoản của bạn đang ở quyền Chỉ xem hoặc chưa được duyệt.');
        return;
      }
      const prev = datasetRef.current;
      const next = updater(prev);
      datasetRef.current = next;
      setDataset(next);
      void saveDataset(next);
      if (driveStatus?.file) {
        setHasUnsyncedDriveChanges(true);
      }

      if (cloudUser && cloudUser.emailVerified && isAccountActive && !isPushingCloudRef.current) {
        pendingWritesRef.current += 1;
        setCloudStatus(navigator.onLine ? 'syncing' : 'offline');
        const userForWrite = cloudUser;
        writeQueueRef.current = writeQueueRef.current
          .then(async () => {
            if (!cloudInitializedRef.current) {
              await pushFullDatasetToCloud(
                next,
                userForWrite,
                cloudExistingIdsRef.current,
              );
              cloudInitializedRef.current = true;
            } else {
              await syncDatasetDeltaToCloud(
                prev,
                next,
                userForWrite,
                cloudExistingIdsRef.current,
              );
            }
            setCloudError(null);
          })
          .catch((error) => {
            const msg = error instanceof Error ? error.message : String(error);
            if (msg.toLowerCase().includes('quota exceeded')) {
              setCloudError(
                'Đã đạt giới hạn ghi miễn phí trong ngày của cơ sở dữ liệu. Giới hạn sẽ đặt lại vào ngày mai.',
              );
            } else if (msg.toLowerCase().includes('permission')) {
              setCloudError(
                'Tài khoản không đủ quyền thực hiện thao tác ghi/xóa này trên máy chủ.',
              );
            } else {
              setCloudError('Đồng bộ thay đổi lên đám mây chưa thành công. Vui lòng thử lại.');
            }
            setCloudStatus('error');
          })
          .finally(() => {
            pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
            if (pendingWritesRef.current === 0) {
              const latest = latestCloudSnapshotRef.current;
              if (
                latest?.dataset &&
                !latest.hasPendingWrites &&
                !isPushingCloudRef.current
              ) {
                applyCloudSnapshot(latest, userForWrite.uid);
              }
              setCloudStatus((curr) =>
                curr === 'error' ? 'error' : navigator.onLine ? 'synced' : 'offline',
              );
            }
          });
      }
    },
    [cloudUser, driveStatus, isSignedIn, canEdit, isAccountActive, showToast, applyCloudSnapshot],
  );

  // Google Sign-In & Drive helper handlers
  const handleDriveRefreshWithToken = useCallback(async (token: string) => {
    setDriveBusy('loading');
    setDriveError(null);
    try {
      const status = await getDriveSyncStatus(token);
      setDriveStatus(status);
    } catch (error) {
      if (error instanceof DriveApiError && error.status === 401) {
        clearCachedToken();
        setDriveToken(null);
        setDriveError('Phiên Google Drive đã hết hạn. Vui lòng cấp lại quyền.');
      } else {
        setDriveError(
          error instanceof Error ? error.message : 'Không thể kiểm tra trạng thái Google Drive.',
        );
      }
    } finally {
      setDriveBusy('idle');
    }
  }, []);

  const handleCloudSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    setDriveError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setCloudUser(user);
      setDriveToken(accessToken);
      showToast(`Đã đăng nhập Google: ${user.displayName || user.email}`);
      if (accessToken) {
        void handleDriveRefreshWithToken(accessToken);
      }
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      const rawMessage = error instanceof Error ? error.message : '';
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      if (
        code === 'auth/unauthorized-domain' ||
        rawMessage.includes('auth/unauthorized-domain')
      ) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setUnauthorizedDomain(host);
        setAuthError(
          `Tên miền "${host}" chưa được cấp phép trong cài đặt Firebase Authentication của dự án.`,
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Trình duyệt đang chặn cửa sổ đăng nhập Google. Vui lòng cho phép pop-up rồi nhấn đăng nhập lại.',
        );
      } else {
        setAuthError(
          rawMessage || 'Đăng nhập Google không thành công. Vui lòng thử lại.',
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  }, [handleDriveRefreshWithToken, showToast]);

  const handleConnectDrive = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    setDriveError(null);
    try {
      const { user, accessToken } = await connectGoogleDrive();
      setCloudUser(user);
      setDriveToken(accessToken);
      if (accessToken) {
        void handleDriveRefreshWithToken(accessToken);
      } else {
        setDriveError('Chưa nhận được quyền truy cập Google Drive. Vui lòng thử lại và tích chọn cấp quyền Drive.');
      }
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      const rawMessage = error instanceof Error ? error.message : '';
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      setDriveError(
        rawMessage || 'Kết nối Google Drive không thành công. Vui lòng thử lại.',
      );
    } finally {
      setIsSigningIn(false);
    }
  }, [handleDriveRefreshWithToken]);

  const handleCloudSignOut = useCallback(async () => {
    await logout();
    setCloudUser(null);
    setUserProfile(null);
    setProfileError(null);
    setDriveToken(null);
    setDriveStatus(null);
    setCloudSnapshot(null);
    setCloudStatus('disconnected');
    latestCloudSnapshotRef.current = null;
    cloudInitializedRef.current = false;
    migratedV7SyncedRef.current = false;
    showToast('Đã đăng xuất tài khoản Google. Ứng dụng chuyển về chế độ cục bộ.');
  }, [showToast]);

  const handlePushLocalToCloud = useCallback(async () => {
    if (!cloudUser || !canEdit) return;
    isPushingCloudRef.current = true;
    setIsPushingCloud(true);
    setCloudStatus('syncing');
    setCloudError(null);
    try {
      await pushFullDatasetToCloud(
        datasetRef.current,
        cloudUser,
        cloudExistingIdsRef.current,
        (label) => setCloudProgressLabel(label),
      );
      cloudInitializedRef.current = true;
      setCloudProgressLabel(null);
      setCloudStatus(navigator.onLine ? 'synced' : 'offline');
      showToast('Đã đẩy toàn bộ dữ liệu lên đám mây dùng chung.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setCloudError(
        msg.toLowerCase().includes('quota exceeded')
          ? 'Đã đạt giới hạn sử dụng miễn phí trong ngày của cơ sở dữ liệu.'
          : 'Không thể đẩy dữ liệu lên đám mây. Vui lòng thử lại.',
      );
      setCloudProgressLabel(null);
      setCloudStatus('error');
    } finally {
      isPushingCloudRef.current = false;
      setIsPushingCloud(false);
    }
  }, [cloudUser, canEdit, showToast]);

  const handleDriveRefresh = useCallback(async () => {
    if (!driveToken) return;
    await handleDriveRefreshWithToken(driveToken);
  }, [driveToken, handleDriveRefreshWithToken]);

  const handleDriveUpload = useCallback(async () => {
    if (!driveToken) return;
    setDriveBusy('uploading');
    setDriveError(null);
    try {
      const result = await uploadDatasetToDrive(driveToken, datasetRef.current, {
        existingFileId: driveStatus?.file?.id ?? null,
        folderId: driveStatus?.folderId ?? null,
      });
      setDriveStatus({
        folderId: result.folderId,
        folderUrl: result.folderUrl,
        file: result.file,
      });
      setHasUnsyncedDriveChanges(false);
      setLastDriveSyncedAt(new Date().toISOString());
      showToast('Đã lưu bản sao lưu dữ liệu lên Google Drive.');
    } catch (error) {
      if (error instanceof DriveApiError && error.status === 401) {
        clearCachedToken();
        setDriveToken(null);
        setDriveError('Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại.');
      } else {
        setDriveError(
          error instanceof Error ? error.message : 'Tải lên Google Drive thất bại.',
        );
      }
    } finally {
      setDriveBusy('idle');
    }
  }, [driveToken, driveStatus, showToast]);

  const handleDriveDownload = useCallback(async () => {
    if (!driveToken || !driveStatus?.file?.id) return;
    setDriveBusy('downloading');
    setDriveError(null);
    try {
      const downloaded = await downloadDatasetFromDrive(driveToken, driveStatus.file.id);
      const migrated = migrateDatasetIfNeeded(downloaded).dataset;
      await saveDataset(migrated);
      datasetRef.current = migrated;
      setDataset(migrated);
      setVisibleRouteIds(new Set(migrated.routes.map((r) => r.id)));
      setSelectedTowerId(null);
      setSelectedFacilityId(null);
      setIsRightPanelOpen(false);
      setFlyToRequest({ type: 'all', nonce: Date.now() });
      setHasUnsyncedDriveChanges(false);
      setLastDriveSyncedAt(new Date().toISOString());
      showToast(
        cloudInitializedRef.current
          ? 'Đã tải dữ liệu từ Google Drive về máy này. Nếu muốn cập nhật lên đám mây chung, hãy nhấn Đẩy dữ liệu.'
          : 'Đã tải dữ liệu từ Google Drive thành công.',
      );
    } catch (error) {
      if (error instanceof DriveApiError && error.status === 401) {
        clearCachedToken();
        setDriveToken(null);
        setDriveError('Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại.');
      } else {
        setDriveError(
          error instanceof Error ? error.message : 'Tải dữ liệu từ Google Drive thất bại.',
        );
      }
    } finally {
      setDriveBusy('idle');
    }
  }, [driveToken, driveStatus, showToast]);

  const handleDriveDelete = useCallback(async () => {
    if (!driveToken || !driveStatus?.file?.id) return;
    setDriveBusy('deleting');
    setDriveError(null);
    try {
      await deleteDriveFile(driveToken, driveStatus.file.id);
      setDriveStatus((prev) => (prev ? { ...prev, file: null } : null));
      setHasUnsyncedDriveChanges(false);
      showToast('Đã xóa file sao lưu trên Google Drive.');
    } catch (error) {
      if (error instanceof DriveApiError && error.status === 401) {
        clearCachedToken();
        setDriveToken(null);
        setDriveError('Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại.');
      } else {
        setDriveError(
          error instanceof Error ? error.message : 'Xóa file trên Google Drive thất bại.',
        );
      }
    } finally {
      setDriveBusy('idle');
    }
  }, [driveToken, driveStatus, showToast]);

  // Sync fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Trình duyệt không cho phép chế độ toàn màn hình trong khung nhúng.');
    }
  };

  const selectedTower = useMemo(
    () => dataset.towers.find((t) => t.id === selectedTowerId) ?? null,
    [dataset.towers, selectedTowerId],
  );

  const selectedFacility = useMemo(
    () => dataset.facilities.find((f) => f.id === selectedFacilityId) ?? null,
    [dataset.facilities, selectedFacilityId],
  );

  const selectedRoute = useMemo(
    () => dataset.routes.find((r) => r.id === selectedRouteId) ?? null,
    [dataset.routes, selectedRouteId],
  );

  const totalInspections = useMemo(
    () =>
      dataset.routes.reduce((sum, r) => sum + r.inspections.length, 0) +
      dataset.towers.reduce((sum, t) => sum + t.inspections.length, 0),
    [dataset.routes, dataset.towers],
  );

  const handleSelectFacility = useCallback((facility: Facility) => {
    setSelectedTowerId(null);
    setSelectedFacilityId(facility.id);
    setFlyToRequest({
      type: 'point',
      lat: facility.latitude,
      lon: facility.longitude,
      zoom: 17.5,
      nonce: Date.now(),
    });
  }, []);

  const handleOpenRouteDetail = useCallback(
    (route: PowerLineRoute, tab: RouteDetailTab = 'basic', editMode = false) => {
      setSelectedTowerId(null);
      setSelectedFacilityId(null);
      setSelectedRouteId(route.id);
      setActiveRouteTab(tab);
      setStartEditMode(editMode);
      setIsRightPanelOpen(true);
      setVisibleRouteIds((prev) => {
        const next = new Set(prev);
        next.add(route.id);
        return next;
      });
    },
    [],
  );

  const handleSelectRoute = useCallback((route: PowerLineRoute) => {
    setSelectedTowerId(null);
    setSelectedFacilityId(null);
    setSelectedRouteId(route.id);
    setActiveRouteTab('basic');
    setStartEditMode(false);
    setIsRightPanelOpen(true);
    setVisibleRouteIds((prev) => {
      const next = new Set(prev);
      next.add(route.id);
      return next;
    });
    setFlyToRequest({
      type: 'route',
      routeId: route.id,
      nonce: Date.now(),
    });
  }, []);

  const handleZoomRoute = useCallback((route: PowerLineRoute) => {
    setSelectedRouteId(route.id);
    setVisibleRouteIds((prev) => {
      const next = new Set(prev);
      next.add(route.id);
      return next;
    });
    setFlyToRequest({
      type: 'route',
      routeId: route.id,
      nonce: Date.now(),
    });
  }, []);

  const handleSelectTowerFromListOrSearch = useCallback(
    (tower: Tower) => {
      setSelectedFacilityId(null);
      setSelectedTowerId(tower.id);
      setSelectedRouteId(tower.routeId);
      setVisibleRouteIds((prev) => {
        const next = new Set(prev);
        next.add(tower.routeId);
        return next;
      });
      setStartEditMode(false);
      setIsRightPanelOpen(true);

      if (tower.latitude !== null && tower.longitude !== null) {
        setActiveTowerTab('basic');
        setFlyToRequest({
          type: 'point',
          lat: tower.latitude,
          lon: tower.longitude,
          zoom: 18.5,
          nonce: Date.now(),
        });
      } else {
        setActiveTowerTab('location');
        showToast(`Trụ ${tower.code} chưa cập nhật tọa độ.`);
      }
    },
    [showToast],
  );

  const handleSelectTowerOnMap = useCallback((tower: Tower) => {
    setSelectedFacilityId(null);
    setSelectedTowerId(tower.id);
    setSelectedRouteId(tower.routeId);
  }, []);

  const handleOpenTowerDetail = useCallback(
    (tower: Tower, tab: TowerDetailTab = 'basic', editMode = false) => {
      setSelectedFacilityId(null);
      setSelectedTowerId(tower.id);
      setActiveTowerTab(tab);
      setStartEditMode(editMode);
      setIsRightPanelOpen(true);
    },
    [],
  );

  const handleUpdateTower = useCallback(
    (updated: Tower) => {
      persistDataset((prev) => ({
        ...prev,
        towers: prev.towers.map((t) => (t.id === updated.id ? updated : t)),
      }));
    },
    [persistDataset],
  );

  const handleDeleteTower = useCallback(
    (tower: Tower) => {
      if (!canDeleteInfra) {
        showToast('Chỉ Quản trị viên (Admin) mới có quyền xóa hồ sơ trụ.');
        setDeleteConfirmTower(null);
        return;
      }
      persistDataset((prev) => ({
        ...prev,
        towers: prev.towers.filter((t) => t.id !== tower.id),
      }));
      if (selectedTowerId === tower.id) {
        setSelectedTowerId(null);
        setIsRightPanelOpen(false);
      }
      setDeleteConfirmTower(null);
      showToast(`Đã xóa hồ sơ trụ ${tower.code}.`);
    },
    [canDeleteInfra, persistDataset, selectedTowerId, showToast],
  );

  const handleAddTower = useCallback(
    (tower: Tower) => {
      persistDataset((prev) => ({
        ...prev,
        towers: [...prev.towers, tower],
      }));
      setVisibleRouteIds((prev) => {
        const next = new Set(prev);
        next.add(tower.routeId);
        return next;
      });
      showToast(`Đã thêm hồ sơ trụ ${tower.code}.`);
    },
    [persistDataset, showToast],
  );

  const handleAddRoute = useCallback(
    (route: PowerLineRoute) => {
      persistDataset((prev) => ({
        ...prev,
        routes: [...prev.routes, route],
      }));
      setVisibleRouteIds((prev) => {
        const next = new Set(prev);
        next.add(route.id);
        return next;
      });
      showToast(`Đã thêm tuyến ${route.name}.`);
    },
    [persistDataset, showToast],
  );

  const handleUpdateRoute = useCallback(
    (updated: PowerLineRoute) => {
      persistDataset((prev) => ({
        ...prev,
        routes: prev.routes.map((r) => (r.id === updated.id ? updated : r)),
      }));
    },
    [persistDataset],
  );

  const handleDeleteRoute = useCallback(
    (route: PowerLineRoute) => {
      if (!canDeleteInfra) {
        showToast('Chỉ Quản trị viên (Admin) mới có quyền xóa hồ sơ đường dây.');
        setDeleteConfirmRoute(null);
        return;
      }
      persistDataset((prev) => ({
        ...prev,
        routes: prev.routes.filter((r) => r.id !== route.id),
      }));
      setVisibleRouteIds((prev) => {
        const next = new Set(prev);
        next.delete(route.id);
        return next;
      });
      if (selectedRouteId === route.id) {
        setSelectedRouteId(null);
        if (!selectedTowerId && !selectedFacilityId) {
          setIsRightPanelOpen(false);
        }
      }
      setDeleteConfirmRoute(null);
      showToast(`Đã xóa hồ sơ đường dây ${route.code}.`);
    },
    [canDeleteInfra, persistDataset, selectedRouteId, selectedTowerId, selectedFacilityId, showToast],
  );

  const handleUpdateFacility = useCallback(
    (updated: Facility) => {
      persistDataset((prev) => ({
        ...prev,
        facilities: prev.facilities.map((f) => (f.id === updated.id ? updated : f)),
      }));
      showToast(`Đã cập nhật thông tin ${updated.name}.`);
    },
    [persistDataset, showToast],
  );

  const handlePickCoordinate = useCallback(
    (lat: number, lon: number) => {
      if (!pickingTower) return;
      const nextStatus: TowerStatus =
        pickingTower.status === 'Chưa cập nhật tọa độ'
          ? 'Đang cập nhật hồ sơ'
          : pickingTower.status;
      const updated: Tower = {
        ...pickingTower,
        latitude: Number(lat.toFixed(15)),
        longitude: Number(lon.toFixed(15)),
        status: nextStatus,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      handleUpdateTower(updated);
      setPickingTower(null);
      setSelectedTowerId(updated.id);
      setActiveTowerTab('location');
      setIsRightPanelOpen(true);
      showToast(`Đã cập nhật tọa độ cho trụ ${updated.code}.`);
    },
    [pickingTower, handleUpdateTower, showToast],
  );

  return (
    <div ref={rootRef} className="w-screen h-screen flex flex-col bg-[#070D17] text-slate-100 overflow-hidden">
      <TopBar
        facilities={dataset.facilities}
        routes={dataset.routes}
        towers={dataset.towers}
        isSidebarOpen={isSidebarOpen}
        isFullscreen={isFullscreen}
        totalInspections={totalInspections}
        cloudStatus={cloudStatus}
        userRole={userRole}
        pendingApprovalCount={isAdmin ? pendingApprovalCount : 0}
        onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
        onToggleFullscreen={handleToggleFullscreen}
        onOpenInspections={() =>
          setInspectionModalState({ open: true, initialTarget: null })
        }
        onOpenDataManager={() =>
          setDataModalState({
            open: true,
            section: 'towers',
            showAddTower: false,
            showAddRoute: false,
          })
        }
        onOpenCloudSync={() => {
          setCloudModalOpen(true);
          if (driveToken && !driveStatus) {
            void handleDriveRefreshWithToken(driveToken);
          }
        }}
        onOpenBackupModal={() => setBackupModalOpen(true)}
        onSelectFacility={handleSelectFacility}
        onSelectRoute={handleSelectRoute}
        onSelectTower={handleSelectTowerFromListOrSearch}
      />

      <main className="flex-1 min-h-0 flex relative overflow-hidden">
        {isSignedIn && !isAccountActive ? (
          <div className="flex-1 flex items-center justify-center p-6 bg-[#070D17]">
            <div className="w-full max-w-lg rounded-2xl bg-[#0A1322] border border-slate-700 p-6 space-y-4 shadow-2xl">
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    isWaitingProfile
                      ? 'bg-sky-500/15 border border-sky-500/40'
                      : isRevoked
                        ? 'bg-red-500/15 border border-red-500/40'
                        : 'bg-amber-500/15 border border-amber-500/40'
                  }`}
                >
                  {isWaitingProfile ? (
                    <Loader2 className="w-5 h-5 text-sky-400 animate-spin" />
                  ) : isRevoked ? (
                    <Lock className="w-5 h-5 text-red-400" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-amber-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white">
                    {isWaitingProfile
                      ? 'Đang xác minh tài khoản truy cập'
                      : isRevoked
                        ? 'Quyền truy cập đã bị thu hồi'
                        : 'Tài khoản đang chờ Quản trị viên phê duyệt'}
                  </h2>
                  <div className="text-xs text-slate-400 mt-0.5 truncate">
                    {cloudUser?.displayName || 'Tài khoản Google'} ({cloudUser?.email})
                  </div>
                </div>
              </div>

              {profileError ? (
                <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-xs text-red-200">
                  {profileError}
                </div>
              ) : isWaitingProfile ? (
                <p className="text-xs text-slate-300 leading-relaxed">
                  Đang kiểm tra trạng thái cấp phép trên hệ thống tập trung...
                </p>
              ) : isRevoked ? (
                <p className="text-xs text-slate-300 leading-relaxed">
                  Tài khoản này đã bị tạm khóa hoặc thu hồi quyền truy cập dữ liệu IALY 500 kV. Vui lòng liên hệ Quản trị viên (
                  <span className="font-mono-tabular text-sky-300">{ROOT_ADMIN_EMAIL}</span>
                  ) để khôi phục nếu cần.
                </p>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed">
                  Hệ thống chỉ cho phép người dùng đã được cấp quyền truy cập dữ liệu tập trung. Yêu cầu của bạn đã được ghi nhận — hãy báo Quản trị viên (
                  <span className="font-mono-tabular text-sky-300">{ROOT_ADMIN_EMAIL}</span>
                  ) vào mục <strong>Đồng bộ đám mây → Tài khoản &amp; Phân quyền</strong> để kích hoạt tài khoản của bạn. Dữ liệu sẽ tự động tải ngay khi được duyệt.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCloudModalOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5 text-sky-400" />
                  Thông tin tài khoản
                </button>
                <button
                  type="button"
                  onClick={() => void handleCloudSignOut()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Đăng xuất Google
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {isSidebarOpen && (
              <LeftSidebar
                facilities={dataset.facilities}
                routes={dataset.routes}
                towers={dataset.towers}
                visibleFacilities={visibleFacilities}
                visibleRouteIds={visibleRouteIds}
                selectedFacilityId={selectedFacilityId}
                selectedRouteId={selectedRouteId}
                canAddRoute={canEdit}
                onToggleFacilities={() => setVisibleFacilities((v) => !v)}
                onToggleRouteVisibility={(routeId) =>
                  setVisibleRouteIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(routeId)) next.delete(routeId);
                    else next.add(routeId);
                    return next;
                  })
                }
                onToggleAllRoutes={() => {
                  const allVisible = dataset.routes.every((r) => visibleRouteIds.has(r.id));
                  if (allVisible) setVisibleRouteIds(new Set());
                  else setVisibleRouteIds(new Set(dataset.routes.map((r) => r.id)));
                }}
                onSelectFacility={handleSelectFacility}
                onSelectRoute={handleSelectRoute}
                onZoomRoute={handleZoomRoute}
                onContextRoute={(route, x, y) => setRouteContextMenu({ route, x, y })}
                onOpenAddRoute={() =>
                  setDataModalState({
                    open: true,
                    section: 'routes',
                    showAddTower: false,
                    showAddRoute: true,
                  })
                }
              />
            )}

            {/* Center GIS Map */}
            <div className="flex-1 min-w-0 h-full relative">
              {hydrated ? (
                <GisMapViewport
                  facilities={dataset.facilities}
                  routes={dataset.routes}
                  towers={dataset.towers}
                  visibleFacilities={visibleFacilities}
                  visibleRouteIds={visibleRouteIds}
                  layerVisibility={layerVisibility}
                  onChangeLayerVisibility={setLayerVisibility}
                  selectedFacilityId={selectedFacilityId}
                  selectedTowerId={selectedTowerId}
                  selectedRouteId={selectedRouteId}
                  flyToRequest={flyToRequest}
                  isPickingCoord={canEdit && Boolean(pickingTower)}
                  pickingTargetCode={pickingTower?.code ?? null}
                  onCancelPickCoord={() => setPickingTower(null)}
                  onPickCoordinate={handlePickCoordinate}
                  onSelectFacility={handleSelectFacility}
                  onSelectRoute={(route) => {
                    setSelectedTowerId(null);
                    setSelectedFacilityId(null);
                    setSelectedRouteId(route.id);
                  }}
                  onContextRoute={(route, x, y) => setRouteContextMenu({ route, x, y })}
                  onOpenRouteDetail={(route) => handleOpenRouteDetail(route, 'basic', false)}
                  onSelectTower={handleSelectTowerOnMap}
                  onContextTower={(tower, x, y) => setContextMenu({ tower, x, y })}
                  onOpenTowerDetail={(tower) => handleOpenTowerDetail(tower, 'basic', false)}
                  onEditFacility={(fac) => {
                    setSelectedTowerId(null);
                    setSelectedFacilityId(fac.id);
                    setIsRightPanelOpen(true);
                  }}
                  canEdit={canEdit}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[#070D17] text-xs text-slate-400">
                  Đang khởi tạo bản đồ GIS và tải dữ liệu công trình...
                </div>
              )}

              {toastMessage && (
                <div className="pointer-events-none absolute top-14 right-4 z-40 px-3.5 py-2 rounded-lg bg-[#0C1524]/95 border border-sky-500/60 text-xs text-slate-100 shadow-xl">
                  {toastMessage}
                </div>
              )}
            </div>

            {/* Right Detail Panel */}
            {isRightPanelOpen && (
              <RightDetailPanel
                selectedTower={selectedTower}
                selectedFacility={selectedFacility}
                selectedRoute={selectedRoute}
                routes={dataset.routes}
                towers={dataset.towers}
                activeTab={activeTowerTab}
                activeRouteTab={activeRouteTab}
                startEditMode={startEditMode}
                canEdit={canEdit}
                canDeleteInfra={canDeleteInfra}
                onChangeTab={(tab) => {
                  setStartEditMode(false);
                  setActiveTowerTab(tab);
                }}
                onChangeRouteTab={(tab) => {
                  setStartEditMode(false);
                  setActiveRouteTab(tab);
                }}
                onClose={() => setIsRightPanelOpen(false)}
                onUpdateTower={handleUpdateTower}
                onDeleteTower={(tower) => handleDeleteTower(tower)}
                onUpdateFacility={handleUpdateFacility}
                onUpdateRoute={handleUpdateRoute}
                onDeleteRoute={(route) => handleDeleteRoute(route)}
                onZoomRoute={handleZoomRoute}
                onSelectTower={(tower) => handleSelectTowerFromListOrSearch(tower)}
                onFlyToPoint={(lat, lon) =>
                  setFlyToRequest({ type: 'point', lat, lon, nonce: Date.now() })
                }
                onStartPickCoord={(tower) => {
                  if (!canEdit) return;
                  setPickingTower(tower);
                  showToast(`Nhấn lên bản đồ để chọn tọa độ cho trụ ${tower.code}.`);
                }}
                onOpenLightbox={(src, caption, capturedAt) =>
                  setLightbox({ src, caption, capturedAt })
                }
              />
            )}
          </>
        )}
      </main>

      {/* Right-click Tower Context Menu */}
      {isAccountActive && contextMenu && (
        <TowerContextMenu
          tower={contextMenu.tower}
          x={contextMenu.x}
          y={contextMenu.y}
          canEdit={canEdit}
          canDeleteInfra={canDeleteInfra}
          onClose={() => setContextMenu(null)}
          onSelectTab={(tower, tab, startEdit) =>
            handleOpenTowerDetail(tower, tab, Boolean(startEdit))
          }
          onOpenInspections={(tower) =>
            setInspectionModalState({
              open: true,
              initialTarget: { kind: 'tower', id: tower.id },
            })
          }
          onDeleteTower={(tower) => setDeleteConfirmTower(tower)}
        />
      )}

      {/* Right-click Route Context Menu */}
      {isAccountActive && routeContextMenu && (
        <RouteContextMenu
          route={routeContextMenu.route}
          x={routeContextMenu.x}
          y={routeContextMenu.y}
          canEdit={canEdit}
          canDeleteInfra={canDeleteInfra}
          onClose={() => setRouteContextMenu(null)}
          onSelectTab={(route, tab, startEdit) =>
            handleOpenRouteDetail(route, tab, Boolean(startEdit))
          }
          onOpenInspections={(route) =>
            setInspectionModalState({
              open: true,
              initialTarget: { kind: 'route', id: route.id },
            })
          }
          onDeleteRoute={(route) => setDeleteConfirmRoute(route)}
        />
      )}

      {/* Delete confirmation modal */}
      {canDeleteInfra && deleteConfirmTower && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeleteConfirmTower(null)}
        >
          <div
            className="w-full max-w-sm bg-[#0C1524] border border-slate-700 rounded-xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-white">
              Xác nhận xóa hồ sơ trụ
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Bạn có chắc chắn muốn xóa hồ sơ trụ{' '}
              <strong className="font-mono-tabular text-white">
                {deleteConfirmTower.code}
              </strong>{' '}
              cùng toàn bộ hình ảnh và lịch sử kiểm tra liên quan?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTower(null)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleDeleteTower(deleteConfirmTower)}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium cursor-pointer"
              >
                Xóa hồ sơ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal for Power Line Route */}
      {canDeleteInfra && deleteConfirmRoute && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeleteConfirmRoute(null)}
        >
          <div
            className="w-full max-w-sm bg-[#0C1524] border border-slate-700 rounded-xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-white">
              Xác nhận xóa hồ sơ đường dây
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Bạn có chắc chắn muốn xóa hồ sơ tuyến{' '}
              <strong className="font-mono-tabular text-white">
                {deleteConfirmRoute.name}
              </strong>{' '}
              cùng toàn bộ hình ảnh và đợt kiểm tra liên quan?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmRoute(null)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => handleDeleteRoute(deleteConfirmRoute)}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium cursor-pointer"
              >
                Xóa hồ sơ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Data Management Modal */}
      {isAccountActive && dataModalState.open && (
        <DataManagerModal
          dataset={dataset}
          initialSection={dataModalState.section}
          initialShowAddTower={dataModalState.showAddTower}
          initialShowAddRoute={dataModalState.showAddRoute}
          canEdit={canEdit}
          canDeleteInfra={canDeleteInfra}
          onClose={() =>
            setDataModalState((prev) => ({
              ...prev,
              open: false,
              showAddTower: false,
              showAddRoute: false,
            }))
          }
          onAddTower={handleAddTower}
          onDeleteTower={handleDeleteTower}
          onSelectTower={(tower) => handleOpenTowerDetail(tower, 'basic', false)}
          onAddRoute={handleAddRoute}
          onSelectRoute={(route) => handleOpenRouteDetail(route, 'basic', false)}
          onDeleteRoute={handleDeleteRoute}
          onUpdateFacility={handleUpdateFacility}
          onOpenLightbox={(src, caption) => setLightbox({ src, caption })}
        />
      )}

      {/* Inspection Batch Manager Modal */}
      {isAccountActive && inspectionModalState.open && (
        <InspectionManagerModal
          dataset={dataset}
          initialTarget={inspectionModalState.initialTarget}
          canEdit={canEdit}
          isAdmin={!isSignedIn || isAdmin}
          currentUserName={
            cloudUser?.displayName ||
            userProfile?.displayName ||
            cloudUser?.email?.split('@')[0] ||
            'Thành viên'
          }
          alertConfig={alertConfig}
          alertStates={alertStates}
          onSaveAlertConfig={handleSaveAlertConfig}
          onUpdateAlertState={handleUpdateAlertState}
          onClose={() =>
            setInspectionModalState({ open: false, initialTarget: null })
          }
          onUpdateRoute={handleUpdateRoute}
          onUpdateTower={handleUpdateTower}
          onOpenLightbox={(src, caption, capturedAt) =>
            setLightbox({ src, caption, capturedAt })
          }
        />
      )}

      {/* Real-time Cloud Sync, Accounts & Google Drive Backup Modal */}
      {cloudModalOpen && (
        <CloudSyncModal
          dataset={dataset}
          user={cloudUser}
          userProfile={userProfile}
          isOnline={isOnline}
          driveToken={driveToken}
          isCheckingAuth={isCheckingAuth}
          isSigningIn={isSigningIn}
          authError={authError}
          unauthorizedDomain={unauthorizedDomain}
          cloudStatus={cloudStatus}
          cloudSnapshot={cloudSnapshot}
          cloudError={cloudError}
          cloudProgressLabel={cloudProgressLabel}
          isPushingCloud={isPushingCloud}
          onPushLocalToCloud={handlePushLocalToCloud}
          driveStatus={driveStatus}
          driveBusy={driveBusy}
          driveError={driveError}
          hasUnsyncedDriveChanges={hasUnsyncedDriveChanges}
          lastDriveSyncedAt={lastDriveSyncedAt}
          onSignIn={handleCloudSignIn}
          onConnectDrive={handleConnectDrive}
          onSignOut={handleCloudSignOut}
          onDriveRefresh={handleDriveRefresh}
          onDriveUpload={handleDriveUpload}
          onDriveDownload={handleDriveDownload}
          onDriveDelete={handleDriveDelete}
          initialTab={isAdmin && pendingApprovalCount > 0 ? 'accounts' : 'live'}
          onClose={() => setCloudModalOpen(false)}
        />
      )}

      {/* Backup & Restore Modal */}
      {isAccountActive && backupModalOpen && (
        <BackupRestoreModal
          dataset={dataset}
          canRestore={canRestore}
          onClose={() => setBackupModalOpen(false)}
          onRestoreDataset={(next) => {
            if (!canRestore) return;
            const migrated = migrateDatasetIfNeeded(next).dataset;
            persistDataset(() => migrated);
            if (cloudUser && cloudUser.emailVerified) {
              void writeAuditLog(cloudUser, {
                action: 'restore',
                targetType: 'workspace',
                targetId: 'ialy_500kv_shared',
                targetLabel: 'Toàn bộ dữ liệu GIS',
                summary: `Khôi phục dữ liệu từ bản sao lưu JSON (${migrated.routes.length} tuyến, ${migrated.towers.length} trụ).`,
              });
            }
            setVisibleRouteIds(new Set(migrated.routes.map((r) => r.id)));
            setSelectedTowerId(null);
            setSelectedFacilityId(null);
            setIsRightPanelOpen(false);
            setFlyToRequest({ type: 'all', nonce: Date.now() });
            showToast('Đã khôi phục dữ liệu thành công.');
          }}
          onResetInitial={() => {
            if (!canRestore) return;
            void resetDatasetToInitial().then((fresh) => {
              if (cloudUser && cloudUser.emailVerified && isAccountActive) {
                persistDataset(() => fresh);
                void writeAuditLog(cloudUser, {
                  action: 'restore',
                  targetType: 'workspace',
                  targetId: 'ialy_500kv_shared',
                  targetLabel: 'Dữ liệu gốc ban đầu',
                  summary: 'Đặt lại dữ liệu về bộ dữ liệu gốc ban đầu.',
                });
              } else {
                datasetRef.current = fresh;
                setDataset(fresh);
              }
              setVisibleRouteIds(new Set(fresh.routes.map((r) => r.id)));
              setSelectedTowerId(null);
              setSelectedFacilityId(null);
              setIsRightPanelOpen(false);
              setFlyToRequest({ type: 'all', nonce: Date.now() });
              showToast('Đã khôi phục dữ liệu gốc ban đầu.');
            });
          }}
        />
      )}

      {/* Photo Lightbox */}
      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          caption={lightbox.caption}
          capturedAt={lightbox.capturedAt}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
