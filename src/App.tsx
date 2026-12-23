import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialDataset } from './data/initialData';
import {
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
  migrateDatasetIfNeeded,
  resetDatasetToInitial,
  saveDataset,
} from './utils/storage';
import {
  clearCachedToken,
  googleSignIn,
  initAuth,
  logout,
} from './utils/googleAuth';
import {
  CloudExistingIds,
  CloudSyncSnapshot,
  pushFullDatasetToCloud,
  subscribeToSharedWorkspace,
  syncDatasetDeltaToCloud,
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
import { TopBar } from './components/TopBar';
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

  // Auth & Real-time Cloud Sync state
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);

  const [cloudStatus, setCloudStatus] = useState<
    'disconnected' | 'connecting' | 'synced' | 'syncing' | 'empty' | 'error'
  >('disconnected');
  const [cloudSnapshot, setCloudSnapshot] = useState<CloudSyncSnapshot | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudProgressLabel, setCloudProgressLabel] = useState<string | null>(null);
  const [isPushingCloud, setIsPushingCloud] = useState(false);

  const cloudExistingIdsRef = useRef<CloudExistingIds>({
    workspaceExists: false,
    facilities: new Set(),
    routes: new Set(),
    towers: new Set(),
    inspections: new Set(),
    photos: new Set(),
  });
  const datasetRef = useRef<GisDataset>(dataset);
  const pendingWritesRef = useRef(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const isPushingCloudRef = useRef(false);
  const hasLoadedFirstSnapshotRef = useRef(false);
  const cloudInitializedRef = useRef(false);
  const lastRemoteSummaryRef = useRef<string | null>(null);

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

  // Listen to Firebase Auth state (persists user across reloads; Drive token remains memory-only)
  useEffect(() => {
    const unsubscribe = initAuth((user, token) => {
      setCloudUser(user);
      setDriveToken(token);
      setIsCheckingAuth(false);
      if (!user) {
        setCloudStatus('disconnected');
        setCloudSnapshot(null);
        setCloudError(null);
        setDriveStatus(null);
        setDriveError(null);
        hasLoadedFirstSnapshotRef.current = false;
        cloudInitializedRef.current = false;
      }
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to shared Firestore workspace in real time when signed in with a verified Google account
  const cloudUserId = cloudUser?.uid ?? null;
  const cloudEmailVerified = cloudUser?.emailVerified ?? false;

  useEffect(() => {
    if (!cloudUserId || !cloudEmailVerified) return;

    setCloudStatus('connecting');
    setCloudError(null);
    hasLoadedFirstSnapshotRef.current = false;

    const unsubscribe = subscribeToSharedWorkspace(
      (snapshot) => {
        cloudExistingIdsRef.current = snapshot.existingIds;
        cloudInitializedRef.current = snapshot.hasAnyData;
        setCloudSnapshot(snapshot);
        setCloudError(null);

        if (!snapshot.hasAnyData) {
          setCloudStatus('empty');
          hasLoadedFirstSnapshotRef.current = true;
          return;
        }

        if (snapshot.dataset && !isPushingCloudRef.current && pendingWritesRef.current === 0) {
          const incoming = snapshot.dataset;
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
            editorUid !== cloudUserId &&
            summaryKey !== lastRemoteSummaryRef.current
          ) {
            lastRemoteSummaryRef.current = summaryKey;
            const editor = snapshot.meta?.lastEditedByName || 'Thành viên khác';
            showToast(`${editor} vừa cập nhật dữ liệu (${snapshot.meta?.lastActionSummary || 'đã đồng bộ'}).`);
          } else if (!hasLoadedFirstSnapshotRef.current) {
            lastRemoteSummaryRef.current = summaryKey;
          }
        }

        hasLoadedFirstSnapshotRef.current = true;
        setCloudStatus(pendingWritesRef.current > 0 ? 'syncing' : 'synced');
      },
      (errMsg) => {
        setCloudError(errMsg);
        setCloudStatus('error');
      },
    );

    return () => {
      unsubscribe();
    };
  }, [cloudUserId, cloudEmailVerified, showToast]);

  // Persist dataset changes to IndexedDB AND enqueue real-time Firestore delta sync
  const persistDataset = useCallback(
    (updater: (prev: GisDataset) => GisDataset) => {
      const prev = datasetRef.current;
      const next = updater(prev);
      datasetRef.current = next;
      setDataset(next);
      void saveDataset(next);
      if (driveStatus?.file) {
        setHasUnsyncedDriveChanges(true);
      }

      if (cloudUser && cloudUser.emailVerified && !isPushingCloudRef.current) {
        pendingWritesRef.current += 1;
        setCloudStatus('syncing');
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
            } else {
              setCloudError('Đồng bộ thay đổi lên đám mây chưa thành công. Vui lòng thử lại.');
            }
            setCloudStatus('error');
          })
          .finally(() => {
            pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
            if (pendingWritesRef.current === 0) {
              setCloudStatus((curr) => (curr === 'error' ? 'error' : 'synced'));
            }
          });
      }
    },
    [cloudUser, driveStatus],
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

  const handleCloudSignOut = useCallback(async () => {
    await logout();
    setCloudUser(null);
    setDriveToken(null);
    setDriveStatus(null);
    setCloudSnapshot(null);
    setCloudStatus('disconnected');
    cloudInitializedRef.current = false;
    showToast('Đã đăng xuất tài khoản Google. Ứng dụng chuyển về chế độ cục bộ.');
  }, [showToast]);

  const handlePushLocalToCloud = useCallback(async () => {
    if (!cloudUser) return;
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
      setCloudStatus('synced');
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
  }, [cloudUser, showToast]);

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
    [persistDataset, selectedTowerId, showToast],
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
    [persistDataset, selectedRouteId, selectedTowerId, selectedFacilityId, showToast],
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
        {isSidebarOpen && (
          <LeftSidebar
            facilities={dataset.facilities}
            routes={dataset.routes}
            towers={dataset.towers}
            visibleFacilities={visibleFacilities}
            visibleRouteIds={visibleRouteIds}
            selectedFacilityId={selectedFacilityId}
            selectedRouteId={selectedRouteId}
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

        {/* Center GIS Map (occupies 85-90%+ of screen when panels collapsed or normal 1920x1080) */}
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
              isPickingCoord={Boolean(pickingTower)}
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
              setPickingTower(tower);
              showToast(`Nhấn lên bản đồ để chọn tọa độ cho trụ ${tower.code}.`);
            }}
            onOpenLightbox={(src, caption, capturedAt) =>
              setLightbox({ src, caption, capturedAt })
            }
          />
        )}
      </main>

      {/* Right-click 10-item Tower Context Menu */}
      {contextMenu && (
        <TowerContextMenu
          tower={contextMenu.tower}
          x={contextMenu.x}
          y={contextMenu.y}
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

      {/* Right-click 10-item Route Context Menu */}
      {routeContextMenu && (
        <RouteContextMenu
          route={routeContextMenu.route}
          x={routeContextMenu.x}
          y={routeContextMenu.y}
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

      {/* Delete confirmation modal (triggered from context menu item 11) */}
      {deleteConfirmTower && (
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
      {deleteConfirmRoute && (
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
      {dataModalState.open && (
        <DataManagerModal
          dataset={dataset}
          initialSection={dataModalState.section}
          initialShowAddTower={dataModalState.showAddTower}
          initialShowAddRoute={dataModalState.showAddRoute}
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

      {/* Inspection Batch Manager Modal (standalone outside detail panels) */}
      {inspectionModalState.open && (
        <InspectionManagerModal
          dataset={dataset}
          initialTarget={inspectionModalState.initialTarget}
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

      {/* Real-time Cloud Sync & Google Drive Backup Modal */}
      {cloudModalOpen && (
        <CloudSyncModal
          dataset={dataset}
          user={cloudUser}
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
          onSignOut={handleCloudSignOut}
          onDriveRefresh={handleDriveRefresh}
          onDriveUpload={handleDriveUpload}
          onDriveDownload={handleDriveDownload}
          onDriveDelete={handleDriveDelete}
          onClose={() => setCloudModalOpen(false)}
        />
      )}

      {/* Backup & Restore Modal */}
      {backupModalOpen && (
        <BackupRestoreModal
          dataset={dataset}
          onClose={() => setBackupModalOpen(false)}
          onRestoreDataset={(next) => {
            const migrated = migrateDatasetIfNeeded(next).dataset;
            persistDataset(() => migrated);
            setVisibleRouteIds(new Set(migrated.routes.map((r) => r.id)));
            setSelectedTowerId(null);
            setSelectedFacilityId(null);
            setIsRightPanelOpen(false);
            setFlyToRequest({ type: 'all', nonce: Date.now() });
            showToast('Đã khôi phục dữ liệu thành công.');
          }}
          onResetInitial={() => {
            void resetDatasetToInitial().then((fresh) => {
              datasetRef.current = fresh;
              setDataset(fresh);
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
