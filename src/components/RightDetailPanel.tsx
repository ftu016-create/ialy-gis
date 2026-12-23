import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ClipboardList,
  Cpu,
  Crosshair,
  Edit3,
  FileText,
  Gauge,
  MapPin,
  Navigation,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DefectRecord,
  DefectResolutionStatus,
  DefectSeverity,
  Facility,
  PowerLineRoute,
  RouteDetailTab,
  Tower,
  TowerDetailTab,
  TowerStatus,
} from '../types/gis';
import { ActualImagesSection } from './ActualImagesSection';
import { InspectionBatchSection } from './InspectionBatchSection';
import { RouteDetailView } from './RouteDetailView';

interface RightDetailPanelProps {
  selectedTower: Tower | null;
  selectedFacility: Facility | null;
  selectedRoute?: PowerLineRoute | null;
  routes: PowerLineRoute[];
  towers?: Tower[];
  activeTab: TowerDetailTab;
  activeRouteTab?: RouteDetailTab;
  startEditMode: boolean;
  onChangeTab: (tab: TowerDetailTab) => void;
  onChangeRouteTab?: (tab: RouteDetailTab) => void;
  onClose: () => void;
  onUpdateTower: (updated: Tower) => void;
  onDeleteTower: (tower: Tower) => void;
  onUpdateFacility: (updated: Facility) => void;
  onUpdateRoute?: (updated: PowerLineRoute) => void;
  onDeleteRoute?: (route: PowerLineRoute) => void;
  onZoomRoute?: (route: PowerLineRoute) => void;
  onSelectTower?: (tower: Tower) => void;
  onFlyToPoint: (lat: number, lon: number) => void;
  onStartPickCoord: (tower: Tower) => void;
  onOpenLightbox: (src: string, caption?: string, capturedAt?: string) => void;
}

async function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxW = 1400;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const RightDetailPanel: React.FC<RightDetailPanelProps> = ({
  selectedTower,
  selectedFacility,
  selectedRoute = null,
  routes,
  towers = [],
  activeTab,
  activeRouteTab = 'basic',
  startEditMode,
  onChangeTab,
  onChangeRouteTab,
  onClose,
  onUpdateTower,
  onDeleteTower,
  onUpdateFacility,
  onUpdateRoute,
  onDeleteRoute,
  onZoomRoute,
  onSelectTower,
  onFlyToPoint,
  onStartPickCoord,
  onOpenLightbox,
}) => {
  // Local form state for selected tower
  const [towerDraft, setTowerDraft] = useState<Tower | null>(null);
  const [isEditingBasic, setIsEditingBasic] = useState(false);
  const [isEditingTech, setIsEditingTech] = useState(false);
  const [isEditingOps, setIsEditingOps] = useState(false);
  const [latInput, setLatInput] = useState('');
  const [lonInput, setLonInput] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const feedbackTimerRef = useRef<number | null>(null);

  // Defect add form state
  const [showAddDefect, setShowAddDefect] = useState(false);
  const [defDesc, setDefDesc] = useState('');
  const [defSeverity, setDefSeverity] = useState<DefectSeverity>('Trung bình');
  const [defDate, setDefDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [defRemedy, setDefRemedy] = useState('');
  const [defStatus, setDefStatus] = useState<DefectResolutionStatus>('Chưa xử lý');

  // Facility edit state
  const [facilityDraft, setFacilityDraft] = useState<Facility | null>(null);
  const [isEditingFacility, setIsEditingFacility] = useState(false);

  // Reset draft only when the selected tower itself changes (not when switching tabs)
  useEffect(() => {
    if (selectedTower) {
      setTowerDraft(structuredClone(selectedTower));
      setLatInput(selectedTower.latitude !== null ? String(selectedTower.latitude) : '');
      setLonInput(selectedTower.longitude !== null ? String(selectedTower.longitude) : '');
      setCoordError(null);
      setConfirmDelete(false);
      setIsEditingTech(false);
      setIsEditingOps(false);
    } else {
      setTowerDraft(null);
    }
  }, [selectedTower]);

  useEffect(() => {
    setIsEditingBasic(Boolean(selectedTower && startEditMode && activeTab === 'basic'));
  }, [selectedTower?.id, startEditMode, activeTab]);

  useEffect(() => {
    if (selectedFacility) {
      setFacilityDraft(structuredClone(selectedFacility));
      setIsEditingFacility(false);
    } else {
      setFacilityDraft(null);
    }
  }, [selectedFacility]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const notifySaved = (msg: string) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setSaveFeedback(msg);
    feedbackTimerRef.current = window.setTimeout(() => {
      setSaveFeedback(null);
      feedbackTimerRef.current = null;
    }, 2600);
  };

  if (!selectedTower && !selectedFacility && !selectedRoute) return null;

  // Render Route Detail View (Đường dây)
  if (selectedRoute && !selectedTower && !selectedFacility) {
    return (
      <RouteDetailView
        route={selectedRoute}
        routes={routes}
        towers={towers}
        activeTab={activeRouteTab}
        startEditMode={startEditMode}
        readImageFile={readImageFileAsDataUrl}
        onChangeTab={(tab) => onChangeRouteTab?.(tab)}
        onClose={onClose}
        onUpdateRoute={(next) => onUpdateRoute?.(next)}
        onDeleteRoute={(r) => onDeleteRoute?.(r)}
        onZoomRoute={(r) => onZoomRoute?.(r)}
        onSelectTower={(t) => onSelectTower?.(t)}
        onOpenLightbox={onOpenLightbox}
      />
    );
  }

  // Render Facility Detail View
  if (selectedFacility && !selectedTower && facilityDraft) {
    return (
      <aside className="w-[410px] max-w-full shrink-0 h-full bg-[#0A1322] border-l border-slate-800/90 flex flex-col overflow-hidden z-25">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-mono-tabular text-slate-400">
              Công trình · {facilityDraft.code}
            </div>
            <h2 className="text-sm font-semibold text-white truncate">
              {facilityDraft.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng bảng thông tin"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {saveFeedback && (
            <div className="px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-600/60 text-emerald-200 text-xs flex items-center gap-2">
              <Check className="w-3.5 h-3.5" />
              {saveFeedback}
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onFlyToPoint(facilityDraft.latitude, facilityDraft.longitude)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              Định vị trên bản đồ
            </button>

            <button
              type="button"
              onClick={() => setIsEditingFacility((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {isEditingFacility ? 'Hủy sửa' : 'Chỉnh sửa'}
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Mã công trình</label>
              <input
                type="text"
                disabled={!isEditingFacility}
                value={facilityDraft.code}
                onChange={(e) =>
                  setFacilityDraft({ ...facilityDraft, code: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 font-mono-tabular disabled:opacity-75"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Tên công trình</label>
              <input
                type="text"
                disabled={!isEditingFacility}
                value={facilityDraft.name}
                onChange={(e) =>
                  setFacilityDraft({ ...facilityDraft, name: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Vĩ độ (Latitude)</label>
                <input
                  type="number"
                  step="any"
                  disabled={!isEditingFacility}
                  value={facilityDraft.latitude}
                  onChange={(e) =>
                    setFacilityDraft({
                      ...facilityDraft,
                      latitude: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 font-mono-tabular disabled:opacity-75"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Kinh độ (Longitude)</label>
                <input
                  type="number"
                  step="any"
                  disabled={!isEditingFacility}
                  value={facilityDraft.longitude}
                  onChange={(e) =>
                    setFacilityDraft({
                      ...facilityDraft,
                      longitude: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 font-mono-tabular disabled:opacity-75"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Đơn vị quản lý</label>
              <input
                type="text"
                disabled={!isEditingFacility}
                value={facilityDraft.managementUnit}
                onChange={(e) =>
                  setFacilityDraft({ ...facilityDraft, managementUnit: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Mô tả chi tiết</label>
              <textarea
                rows={4}
                disabled={!isEditingFacility}
                value={facilityDraft.description}
                onChange={(e) =>
                  setFacilityDraft({ ...facilityDraft, description: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75 leading-relaxed"
              />
            </div>

            {isEditingFacility && (
              <button
                type="button"
                onClick={() => {
                  onUpdateFacility({
                    ...facilityDraft,
                    updatedAt: new Date().toISOString().slice(0, 10),
                  });
                  setIsEditingFacility(false);
                  notifySaved('Đã lưu thông tin công trình.');
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Lưu thay đổi công trình
              </button>
            )}
          </div>
        </div>
      </aside>
    );
  }

  if (!towerDraft) return null;

  const routeName = routes.find((r) => r.id === towerDraft.routeId)?.name ?? towerDraft.routeId;
  const hasCoords = towerDraft.latitude !== null && towerDraft.longitude !== null;

  const actualImageCount = towerDraft.images.filter((i) => i.category === 'actual').length;
  const displayTowerLabel =
    towerDraft.code === 'Xà Pooc tích'
      ? `Xà Pooc tích (${towerDraft.id.endsWith('-CT') ? 'CT' : 'OPY'})`
      : towerDraft.code;

  const tabs: { id: TowerDetailTab; label: string; icon: React.ReactNode }[] = [
    { id: 'basic', label: 'Cơ bản', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'technical', label: 'Kỹ thuật', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'operational', label: 'Vận hành', icon: <Gauge className="w-3.5 h-3.5" /> },
    {
      id: 'actual-images',
      label: actualImageCount > 0 ? `Ảnh thực tế (${actualImageCount})` : 'Ảnh thực tế',
      icon: <Camera className="w-3.5 h-3.5" />,
    },
    {
      id: 'inspections',
      label:
        towerDraft.inspections.length > 0
          ? `Đợt kiểm tra (${towerDraft.inspections.length})`
          : 'Đợt kiểm tra',
      icon: <ClipboardList className="w-3.5 h-3.5" />,
    },
    {
      id: 'defects',
      label: towerDraft.defects.length > 0 ? `Tồn tại (${towerDraft.defects.length})` : 'Tồn tại',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
    },
    { id: 'location', label: 'Tọa độ', icon: <MapPin className="w-3.5 h-3.5" /> },
  ];

  const handleSaveTower = (nextTower: Tower, msg: string) => {
    const stamped: Tower = {
      ...nextTower,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setTowerDraft(stamped);
    onUpdateTower(stamped);
    notifySaved(msg);
  };

  return (
    <aside className="w-[430px] max-w-full shrink-0 h-full bg-[#0A1322] border-l border-slate-800/90 flex flex-col overflow-hidden z-25">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400 truncate">{routeName}</div>
          <h2 className="text-base font-semibold text-white mt-0.5 flex items-center gap-2 truncate">
            <span>Hồ sơ {displayTowerLabel}</span>
          </h2>
          <div className="text-[11px] text-sky-400 mt-0.5">{towerDraft.status}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {hasCoords && (
            <button
              type="button"
              onClick={() =>
                onFlyToPoint(towerDraft.latitude as number, towerDraft.longitude as number)
              }
              title="Di chuyển bản đồ đến cột"
              className="p-1.5 rounded-lg text-sky-400 hover:bg-slate-800 cursor-pointer"
            >
              <Navigation className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng hồ sơ cột"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="px-3 py-2 border-b border-slate-800 flex flex-wrap gap-1 bg-[#080F1B]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeTab(tab.id)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {saveFeedback && (
          <div className="px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-600/60 text-emerald-200 text-xs flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{saveFeedback}</span>
          </div>
        )}

        {/* TAB 1: THÔNG TIN CƠ BẢN */}
        {activeTab === 'basic' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Thông tin cơ bản</span>
              <button
                type="button"
                onClick={() => setIsEditingBasic((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                {isEditingBasic ? 'Đóng sửa' : 'Chỉnh sửa'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Mã cột</label>
                <input
                  type="text"
                  disabled={!isEditingBasic}
                  value={towerDraft.code}
                  onChange={(e) => setTowerDraft({ ...towerDraft, code: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 font-mono-tabular disabled:opacity-75"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Tên cột</label>
                <input
                  type="text"
                  disabled={!isEditingBasic}
                  value={towerDraft.name}
                  onChange={(e) => setTowerDraft({ ...towerDraft, name: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Tuyến đường dây</label>
              <select
                disabled={!isEditingBasic}
                value={towerDraft.routeId}
                onChange={(e) => setTowerDraft({ ...towerDraft, routeId: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Vĩ độ</label>
                <div className="px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-800 font-mono-tabular text-slate-200">
                  {towerDraft.latitude !== null ? towerDraft.latitude : 'Chưa cập nhật'}
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Kinh độ</label>
                <div className="px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-800 font-mono-tabular text-slate-200">
                  {towerDraft.longitude !== null ? towerDraft.longitude : 'Chưa cập nhật'}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Đơn vị quản lý</label>
              <input
                type="text"
                disabled={!isEditingBasic}
                placeholder="Chưa nhập đơn vị quản lý"
                value={towerDraft.managementUnit}
                onChange={(e) =>
                  setTowerDraft({ ...towerDraft, managementUnit: e.target.value })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 placeholder:text-slate-600 disabled:opacity-75"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Trạng thái hồ sơ</label>
                <select
                  disabled={!isEditingBasic}
                  value={towerDraft.status}
                  onChange={(e) =>
                    setTowerDraft({ ...towerDraft, status: e.target.value as TowerStatus })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
                >
                  <option value="Đang cập nhật hồ sơ">Đang cập nhật hồ sơ</option>
                  <option value="Đã hoàn thiện hồ sơ">Đã hoàn thiện hồ sơ</option>
                  <option value="Chưa cập nhật tọa độ">Chưa cập nhật tọa độ</option>
                  <option value="Cần kiểm tra">Cần kiểm tra</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Ngày cập nhật</label>
                <input
                  type="text"
                  disabled
                  value={towerDraft.updatedAt}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-800 text-slate-400 font-mono-tabular"
                />
              </div>
            </div>

            {isEditingBasic && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSaveTower(towerDraft, 'Đã lưu thông tin cơ bản.');
                    setIsEditingBasic(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Lưu thông tin cơ bản
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTower) setTowerDraft(structuredClone(selectedTower));
                    setIsEditingBasic(false);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            )}

            <div className="pt-4 border-t border-slate-800/80">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa hồ sơ cột này
                </button>
              ) : (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/60 space-y-2">
                  <div className="text-xs text-red-200">
                    Xác nhận xóa vĩnh viễn hồ sơ cột <strong>{towerDraft.code}</strong>?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDeleteTower(towerDraft)}
                      className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white text-xs font-medium cursor-pointer"
                    >
                      Xác nhận xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: THÔNG SỐ KỸ THUẬT */}
        {activeTab === 'technical' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">Thông số kỹ thuật</span>
              <button
                type="button"
                onClick={() => setIsEditingTech((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                {isEditingTech ? 'Đóng sửa' : 'Nhập / Chỉnh sửa'}
              </button>
            </div>

            {(
              [
                { key: 'towerType', label: 'Loại / Ký hiệu cột', placeholder: 'Chưa cập nhật (VD: 1NT-530B, N511-66C...)' },
                { key: 'height', label: 'Chiều cao cột', placeholder: 'Chưa cập nhật (VD: 42.5 m)' },
                { key: 'material', label: 'Vật liệu', placeholder: 'Chưa cập nhật' },
                { key: 'foundationType', label: 'Loại móng trụ', placeholder: 'Chưa cập nhật' },
                { key: 'circuits', label: 'Số mạch / Pha', placeholder: 'Chưa cập nhật' },
                { key: 'conductorInfo', label: 'Thông tin dây dẫn / chống sét', placeholder: 'Chưa cập nhật' },
                { key: 'insulatorInfo', label: 'Thông tin sứ cách điện', placeholder: 'Chưa cập nhật' },
                { key: 'groundingType', label: 'Kiểu tiếp địa', placeholder: 'Chưa cập nhật (VD: TĐ-3, 3TĐ-2, RS 4, RS 12D)' },
                { key: 'anchorBoltType', label: 'Kiểu bu lông neo', placeholder: 'Chưa cập nhật (VD: BL 64-350, BL 48-250...)' },
                { key: 'spanInfo', label: 'Chiều dài khoảng đường dây', placeholder: 'Chưa cập nhật' },
              ] as { key: keyof Tower['technicalSpecs']; label: string; placeholder: string }[]
            ).map((field) => (
              <div key={field.key}>
                <label className="block text-slate-400 mb-1">{field.label}</label>
                <input
                  type="text"
                  disabled={!isEditingTech}
                  placeholder={field.placeholder}
                  value={towerDraft.technicalSpecs[field.key] ?? ''}
                  onChange={(e) =>
                    setTowerDraft({
                      ...towerDraft,
                      technicalSpecs: {
                        ...towerDraft.technicalSpecs,
                        [field.key]: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 placeholder:text-slate-600 disabled:opacity-75"
                />
              </div>
            ))}

            <div>
              <label className="block text-slate-400 mb-1">Ghi chú kỹ thuật</label>
              <textarea
                rows={3}
                disabled={!isEditingTech}
                placeholder="Chưa có ghi chú kỹ thuật"
                value={towerDraft.technicalSpecs.technicalNotes}
                onChange={(e) =>
                  setTowerDraft({
                    ...towerDraft,
                    technicalSpecs: {
                      ...towerDraft.technicalSpecs,
                      technicalNotes: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 placeholder:text-slate-600 disabled:opacity-75"
              />
            </div>

            {isEditingTech && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSaveTower(towerDraft, 'Đã lưu thông số kỹ thuật.');
                    setIsEditingTech(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Lưu thông số kỹ thuật
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTower) setTowerDraft(structuredClone(selectedTower));
                    setIsEditingTech(false);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: THÔNG SỐ VẬN HÀNH */}
        {activeTab === 'operational' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">Thông số vận hành</span>
              <button
                type="button"
                onClick={() => setIsEditingOps((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                {isEditingOps ? 'Đóng sửa' : 'Nhập / Chỉnh sửa'}
              </button>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Điện áp</label>
              <input
                type="text"
                disabled={!isEditingOps}
                placeholder="Chưa cập nhật (VD: 500 kV)"
                value={towerDraft.operationalSpecs.voltage}
                onChange={(e) =>
                  setTowerDraft({
                    ...towerDraft,
                    operationalSpecs: {
                      ...towerDraft.operationalSpecs,
                      voltage: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 placeholder:text-slate-600 disabled:opacity-75"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Tình trạng vận hành</label>
              <input
                type="text"
                disabled={!isEditingOps}
                placeholder="Chưa cập nhật"
                value={towerDraft.operationalSpecs.operationalStatus}
                onChange={(e) =>
                  setTowerDraft({
                    ...towerDraft,
                    operationalSpecs: {
                      ...towerDraft.operationalSpecs,
                      operationalStatus: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 placeholder:text-slate-600 disabled:opacity-75"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Ngày kiểm tra gần nhất</label>
              <input
                type="date"
                disabled={!isEditingOps}
                value={towerDraft.operationalSpecs.lastInspectionDate}
                onChange={(e) =>
                  setTowerDraft({
                    ...towerDraft,
                    operationalSpecs: {
                      ...towerDraft.operationalSpecs,
                      lastInspectionDate: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 font-mono-tabular disabled:opacity-75"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Ghi chú vận hành</label>
              <textarea
                rows={4}
                disabled={!isEditingOps}
                placeholder="Chưa có ghi chú vận hành"
                value={towerDraft.operationalSpecs.operationalNotes}
                onChange={(e) =>
                  setTowerDraft({
                    ...towerDraft,
                    operationalSpecs: {
                      ...towerDraft.operationalSpecs,
                      operationalNotes: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 placeholder:text-slate-600 disabled:opacity-75"
              />
            </div>

            {isEditingOps && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSaveTower(towerDraft, 'Đã lưu thông số vận hành.');
                    setIsEditingOps(false);
                  }}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Lưu thông số vận hành
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTower) setTowerDraft(structuredClone(selectedTower));
                    setIsEditingOps(false);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: HÌNH ẢNH THỰC TẾ */}
        {activeTab === 'actual-images' && (
          <ActualImagesSection
            title={`Hình ảnh thực tế ${displayTowerLabel}`}
            images={towerDraft.images}
            readImageFile={readImageFileAsDataUrl}
            onSaveImages={(nextImages, msg) =>
              handleSaveTower({ ...towerDraft, images: nextImages }, msg)
            }
            onOpenLightbox={onOpenLightbox}
          />
        )}

        {/* TAB 5: ĐỢT KIỂM TRA (GỘP ẢNH KIỂM TRA + KIỂM TRA + MÔ TẢ) */}
        {activeTab === 'inspections' && (
          <InspectionBatchSection
            inspections={towerDraft.inspections}
            entityLabel={`Cột ${towerDraft.code}`}
            defaults={{
              managementUnit: towerDraft.managementUnit,
              feederLine: routes.find((r) => r.id === towerDraft.routeId)?.name ?? towerDraft.routeId,
              fromPosition: towerDraft.code,
              toPosition: towerDraft.code,
            }}
            suggestions={{
              managementUnits: [
                towerDraft.managementUnit,
                ...routes.map((r) => r.managementUnit),
              ],
              positions: towers
                .filter((t) => t.routeId === towerDraft.routeId)
                .sort((a, b) => a.order - b.order)
                .map((t) =>
                  t.code === 'Xà Pooc tích'
                    ? `Xà Pooc tích (${t.id.endsWith('-CT') ? 'CT' : 'OPY'})`
                    : t.code,
                ),
              feederLines: routes.map((r) => r.name),
            }}
            readImageFile={readImageFileAsDataUrl}
            onChangeInspections={(next, msg) =>
              handleSaveTower({ ...towerDraft, inspections: next }, msg)
            }
            onOpenLightbox={onOpenLightbox}
          />
        )}

        {/* TAB 7: LƯU Ý VÀ TỒN TẠI */}
        {activeTab === 'defects' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Lưu ý và tồn tại ({towerDraft.defects.length})
              </span>
              <button
                type="button"
                onClick={() => setShowAddDefect((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ghi nhận tồn tại
              </button>
            </div>

            {showAddDefect && (
              <div className="p-3 rounded-lg bg-[#0F1B2E] border border-slate-700 space-y-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Nội dung tồn tại</label>
                  <textarea
                    rows={2}
                    value={defDesc}
                    onChange={(e) => setDefDesc(e.target.value)}
                    placeholder="Mô tả khiếm khuyết, hành lang tuyến, tiếp địa..."
                    className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Mức độ</label>
                    <select
                      value={defSeverity}
                      onChange={(e) => setDefSeverity(e.target.value as DefectSeverity)}
                      className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                    >
                      <option value="Thấp">Thấp</option>
                      <option value="Trung bình">Trung bình</option>
                      <option value="Cao">Cao</option>
                      <option value="Nghiêm trọng">Nghiêm trọng</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Ngày ghi nhận</label>
                    <input
                      type="date"
                      value={defDate}
                      onChange={(e) => setDefDate(e.target.value)}
                      className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Biện pháp xử lý</label>
                  <input
                    type="text"
                    value={defRemedy}
                    onChange={(e) => setDefRemedy(e.target.value)}
                    className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Trạng thái khắc phục</label>
                  <select
                    value={defStatus}
                    onChange={(e) =>
                      setDefStatus(e.target.value as DefectResolutionStatus)
                    }
                    className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                  >
                    <option value="Chưa xử lý">Chưa xử lý</option>
                    <option value="Đang xử lý">Đang xử lý</option>
                    <option value="Đã khắc phục">Đã khắc phục</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!defDesc.trim()) return;
                      const rec: DefectRecord = {
                        id: `${Date.now()}`,
                        description: defDesc.trim(),
                        severity: defSeverity,
                        recordedDate: defDate,
                        remedy: defRemedy.trim(),
                        resolutionStatus: defStatus,
                      };
                      handleSaveTower(
                        {
                          ...towerDraft,
                          defects: [rec, ...towerDraft.defects],
                        },
                        'Đã ghi nhận tồn tại mới.',
                      );
                      setDefDesc('');
                      setDefRemedy('');
                      setShowAddDefect(false);
                    }}
                    className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium cursor-pointer"
                  >
                    Lưu tồn tại
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddDefect(false)}
                    className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}

            {towerDraft.defects.length === 0 ? (
              <div className="py-8 text-center text-slate-400 border border-dashed border-slate-800 rounded-lg">
                Chưa có lưu ý hoặc tồn tại nào được ghi nhận.
              </div>
            ) : (
              <div className="space-y-2.5">
                {towerDraft.defects.map((def) => (
                  <div
                    key={def.id}
                    className="p-3 rounded-lg bg-[#0F1B2E] border border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-slate-400">
                        {def.recordedDate} · Mức độ:{' '}
                        <strong
                          className={
                            def.severity === 'Nghiêm trọng' || def.severity === 'Cao'
                              ? 'text-red-400'
                              : 'text-amber-300'
                          }
                        >
                          {def.severity}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveTower(
                            {
                              ...towerDraft,
                              defects: towerDraft.defects.filter((d) => d.id !== def.id),
                            },
                            'Đã xóa mục tồn tại.',
                          )
                        }
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-slate-100">{def.description}</div>
                    {def.remedy && (
                      <div className="text-slate-300">Biện pháp: {def.remedy}</div>
                    )}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                      <span className="text-slate-400">Khắc phục:</span>
                      <select
                        value={def.resolutionStatus}
                        onChange={(e) => {
                          const nextStatus = e.target.value as DefectResolutionStatus;
                          handleSaveTower(
                            {
                              ...towerDraft,
                              defects: towerDraft.defects.map((d) =>
                                d.id === def.id
                                  ? { ...d, resolutionStatus: nextStatus }
                                  : d,
                              ),
                            },
                            'Đã cập nhật trạng thái khắc phục.',
                          );
                        }}
                        className="px-2 py-1 rounded bg-[#0A1322] border border-slate-700 text-slate-100 text-[11px]"
                      >
                        <option value="Chưa xử lý">Chưa xử lý</option>
                        <option value="Đang xử lý">Đang xử lý</option>
                        <option value="Đã khắc phục">Đã khắc phục</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 8: VỊ TRÍ VÀ TỌA ĐỘ */}
        {activeTab === 'location' && (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-[#0F1B2E] border border-slate-800 space-y-2">
              <div className="font-semibold text-slate-200">Tọa độ hiện tại</div>
              {hasCoords ? (
                <div className="font-mono-tabular text-slate-200 space-y-1">
                  <div>Vĩ độ (Latitude): {towerDraft.latitude}</div>
                  <div>Kinh độ (Longitude): {towerDraft.longitude}</div>
                </div>
              ) : (
                <div className="text-amber-400 font-medium">
                  Chưa cập nhật tọa độ — cột này chưa hiển thị marker trên bản đồ và không tự nội suy vị trí.
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Nhập Vĩ độ mới</label>
                <input
                  type="text"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="VD: 14.2089123"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700 text-slate-100 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Nhập Kinh độ mới</label>
                <input
                  type="text"
                  value={lonInput}
                  onChange={(e) => setLonInput(e.target.value)}
                  placeholder="VD: 107.8081234"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700 text-slate-100 font-mono-tabular"
                />
              </div>
            </div>

            {coordError && (
              <div className="text-red-400 text-xs">{coordError}</div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  const lat = Number(latInput.trim());
                  const lon = Number(lonInput.trim());
                  if (
                    latInput.trim() === '' ||
                    lonInput.trim() === '' ||
                    !Number.isFinite(lat) ||
                    !Number.isFinite(lon) ||
                    lat < -90 ||
                    lat > 90 ||
                    lon < -180 ||
                    lon > 180
                  ) {
                    setCoordError('Vui lòng nhập Vĩ độ (-90..90) và Kinh độ (-180..180) hợp lệ.');
                    return;
                  }
                  setCoordError(null);
                  const nextStatus: TowerStatus =
                    towerDraft.status === 'Chưa cập nhật tọa độ'
                      ? 'Đang cập nhật hồ sơ'
                      : towerDraft.status;
                  handleSaveTower(
                    {
                      ...towerDraft,
                      latitude: lat,
                      longitude: lon,
                      status: nextStatus,
                    },
                    'Đã cập nhật tọa độ cột.',
                  );
                }}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Cập nhật tọa độ
              </button>

              <button
                type="button"
                onClick={() => onStartPickCoord(towerDraft)}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 font-medium cursor-pointer"
              >
                <Crosshair className="w-4 h-4" />
                Chọn vị trí trực tiếp trên bản đồ
              </button>

              {hasCoords && (
                <button
                  type="button"
                  onClick={() => {
                    setLatInput('');
                    setLonInput('');
                    handleSaveTower(
                      {
                        ...towerDraft,
                        latitude: null,
                        longitude: null,
                        status: 'Chưa cập nhật tọa độ',
                      },
                      'Đã gỡ tọa độ cột.',
                    );
                  }}
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                >
                  Đặt về trạng thái chưa có tọa độ
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
