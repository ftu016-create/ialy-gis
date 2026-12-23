import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ClipboardList,
  Cpu,
  Edit3,
  FileText,
  Gauge,
  Navigation,
  Plus,
  Ruler,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DefectRecord,
  DefectResolutionStatus,
  DefectSeverity,
  PowerLineRoute,
  RouteDetailTab,
  Tower,
  TowerStatus,
} from '../types/gis';
import { ROUTE_SPANS } from '../data/technicalData';
import { ActualImagesSection } from './ActualImagesSection';
import { InspectionBatchSection } from './InspectionBatchSection';

interface RouteDetailViewProps {
  route: PowerLineRoute;
  routes?: PowerLineRoute[];
  towers: Tower[];
  activeTab: RouteDetailTab;
  startEditMode: boolean;
  readImageFile: (file: File) => Promise<string>;
  onChangeTab: (tab: RouteDetailTab) => void;
  onClose: () => void;
  onUpdateRoute: (updated: PowerLineRoute) => void;
  onDeleteRoute: (route: PowerLineRoute) => void;
  onZoomRoute: (route: PowerLineRoute) => void;
  onSelectTower: (tower: Tower) => void;
  onOpenLightbox: (src: string, caption?: string, capturedAt?: string) => void;
}

export const RouteDetailView: React.FC<RouteDetailViewProps> = ({
  route,
  routes = [],
  towers,
  activeTab,
  startEditMode,
  readImageFile,
  onChangeTab,
  onClose,
  onUpdateRoute,
  onDeleteRoute,
  onZoomRoute,
  onSelectTower,
  onOpenLightbox,
}) => {
  const [draft, setDraft] = useState<PowerLineRoute>(() => structuredClone(route));
  const [isEditingBasic, setIsEditingBasic] = useState(false);
  const [isEditingTech, setIsEditingTech] = useState(false);
  const [isEditingOps, setIsEditingOps] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const feedbackTimerRef = useRef<number | null>(null);

  // Defect form state
  const [showAddDefect, setShowAddDefect] = useState(false);
  const [defDesc, setDefDesc] = useState('');
  const [defSeverity, setDefSeverity] = useState<DefectSeverity>('Trung bình');
  const [defDate, setDefDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [defRemedy, setDefRemedy] = useState('');
  const [defStatus, setDefStatus] = useState<DefectResolutionStatus>('Chưa xử lý');

  // Reset draft only when the selected route object itself changes (not when switching tabs)
  useEffect(() => {
    setDraft(structuredClone(route));
    setConfirmDelete(false);
    setIsEditingTech(false);
    setIsEditingOps(false);
  }, [route]);

  useEffect(() => {
    setIsEditingBasic(Boolean(startEditMode && activeTab === 'basic'));
  }, [route.id, startEditMode, activeTab]);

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

  const handleSave = (nextRoute: PowerLineRoute, msg: string) => {
    const stamped: PowerLineRoute = {
      ...nextRoute,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setDraft(stamped);
    onUpdateRoute(stamped);
    notifySaved(msg);
  };

  const routeTowers = towers
    .filter((t) => t.routeId === route.id)
    .sort((a, b) => a.order - b.order);
  const spanData = ROUTE_SPANS[route.id];
  const actualImagesCount = draft.images.filter((i) => i.category === 'actual').length;

  const tabs: { id: RouteDetailTab; label: string; icon: React.ReactNode }[] = [
    { id: 'basic', label: 'Cơ bản', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'technical', label: 'Kỹ thuật', icon: <Cpu className="w-3.5 h-3.5" /> },
    { id: 'operational', label: 'Vận hành', icon: <Gauge className="w-3.5 h-3.5" /> },
    {
      id: 'actual-images',
      label: actualImagesCount > 0 ? `Ảnh thực tế (${actualImagesCount})` : 'Ảnh thực tế',
      icon: <Camera className="w-3.5 h-3.5" />,
    },
    {
      id: 'inspections',
      label:
        draft.inspections.length > 0
          ? `Đợt kiểm tra (${draft.inspections.length})`
          : 'Đợt kiểm tra',
      icon: <ClipboardList className="w-3.5 h-3.5" />,
    },
    {
      id: 'defects',
      label: draft.defects.length > 0 ? `Tồn tại (${draft.defects.length})` : 'Tồn tại',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
    },
    {
      id: 'spans',
      label: routeTowers.length > 0 ? `Khoảng cột (${routeTowers.length})` : 'Khoảng cột',
      icon: <Ruler className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <aside className="w-[430px] max-w-full shrink-0 h-full bg-[#0A1322] border-l border-slate-800/90 flex flex-col overflow-hidden z-25">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: draft.colorHex }}
            />
            <span>Tuyến đường dây 500 kV</span>
          </div>
          <h2 className="text-base font-semibold text-white mt-0.5 truncate">
            Hồ sơ {draft.code}
          </h2>
          <div className="text-[11px] text-sky-400 mt-0.5">{draft.status}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onZoomRoute(route)}
            title="Phóng to toàn tuyến trên bản đồ"
            className="p-1.5 rounded-lg text-sky-400 hover:bg-slate-800 cursor-pointer"
          >
            <Navigation className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng hồ sơ đường dây"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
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

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {saveFeedback && (
          <div className="px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-600/60 text-emerald-200 text-xs flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{saveFeedback}</span>
          </div>
        )}

        {/* TAB 1: CƠ BẢN */}
        {activeTab === 'basic' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">Thông tin cơ bản đường dây</span>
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
                <label className="block text-slate-400 mb-1">Mã tuyến</label>
                <input
                  type="text"
                  disabled={!isEditingBasic}
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 font-mono-tabular disabled:opacity-75"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Màu hiển thị</label>
                <input
                  type="color"
                  disabled={!isEditingBasic}
                  value={draft.colorHex}
                  onChange={(e) => setDraft({ ...draft, colorHex: e.target.value })}
                  className="w-full h-[34px] rounded-lg bg-[#0F1B2E] border border-slate-700/80 cursor-pointer disabled:opacity-75"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Tên tuyến đường dây</label>
              <input
                type="text"
                disabled={!isEditingBasic}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Số vị trí cột</label>
                <div className="px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-800 font-mono-tabular text-slate-200">
                  {routeTowers.length} vị trí
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Chiều dài tuyến</label>
                <div className="px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-800 font-mono-tabular text-slate-200">
                  {draft.technicalSpecs.totalLengthKm ||
                    (draft.officialLengthKm
                      ? `${draft.officialLengthKm.toString().replace('.', ',')} km`
                      : 'Chưa cập nhật')}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Đơn vị quản lý</label>
              <input
                type="text"
                disabled={!isEditingBasic}
                value={draft.managementUnit}
                onChange={(e) => setDraft({ ...draft, managementUnit: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Trạng thái hồ sơ</label>
                <select
                  disabled={!isEditingBasic}
                  value={draft.status}
                  onChange={(e) =>
                    setDraft({ ...draft, status: e.target.value as TowerStatus })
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
                  value={draft.updatedAt}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-800 text-slate-400 font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Mô tả tuyến</label>
              <textarea
                rows={3}
                disabled={!isEditingBasic}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75 leading-relaxed"
              />
            </div>

            {isEditingBasic && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSave(draft, 'Đã lưu thông tin cơ bản đường dây.');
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
                    setDraft(structuredClone(route));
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
                  Xóa hồ sơ đường dây này
                </button>
              ) : (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-700/60 space-y-2">
                  <div className="text-xs text-red-200">
                    Xác nhận xóa vĩnh viễn đường dây <strong>{draft.code}</strong>?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDeleteRoute(draft)}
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
              <span className="font-semibold text-slate-200">Thông số kỹ thuật đường dây</span>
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
                { key: 'startPoint', label: 'Điểm đầu' },
                { key: 'endPoint', label: 'Điểm cuối' },
                { key: 'totalLengthKm', label: 'Tổng chiều dài' },
                { key: 'circuits', label: 'Số pha / Mạch' },
                { key: 'conductorType', label: 'Loại dây dẫn' },
                { key: 'conductorInfo', label: 'Chi tiết dây dẫn' },
                { key: 'groundWireType', label: 'Dây chống sét' },
                { key: 'opgwType', label: 'Dây cáp quang (OPGW)' },
                { key: 'foundationType', label: 'Loại móng trụ' },
                { key: 'groundingType', label: 'Tiếp địa cột' },
                { key: 'terrainInfo', label: 'Vị trí / Địa hình lắp đặt' },
              ] as { key: keyof PowerLineRoute['technicalSpecs']; label: string }[]
            ).map((field) => (
              <div key={field.key}>
                <label className="block text-slate-400 mb-1">{field.label}</label>
                <input
                  type="text"
                  disabled={!isEditingTech}
                  value={draft.technicalSpecs[field.key]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      technicalSpecs: {
                        ...draft.technicalSpecs,
                        [field.key]: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
                />
              </div>
            ))}

            {(
              [
                { key: 'towerSummary', label: 'Tổng hợp trụ cột' },
                { key: 'insulatorInfo', label: 'Sứ cách điện & chuỗi sứ' },
                { key: 'spacerDamperInfo', label: 'Khung định vị, khóa néo & chống rung' },
                { key: 'technicalNotes', label: 'Ghi chú kỹ thuật & khoảng cột' },
              ] as { key: keyof PowerLineRoute['technicalSpecs']; label: string }[]
            ).map((field) => (
              <div key={field.key}>
                <label className="block text-slate-400 mb-1">{field.label}</label>
                <textarea
                  rows={3}
                  disabled={!isEditingTech}
                  value={draft.technicalSpecs[field.key]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      technicalSpecs: {
                        ...draft.technicalSpecs,
                        [field.key]: e.target.value,
                      },
                    })
                  }
                  className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75 leading-relaxed"
                />
              </div>
            ))}

            {isEditingTech && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSave(draft, 'Đã lưu thông số kỹ thuật đường dây.');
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
                    setDraft(structuredClone(route));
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
              <span className="font-semibold text-slate-200">Thông số vận hành đường dây</span>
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
              <label className="block text-slate-400 mb-1">Cấp điện áp</label>
              <input
                type="text"
                disabled={!isEditingOps}
                value={draft.operationalSpecs.voltage}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalSpecs: { ...draft.operationalSpecs, voltage: e.target.value },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Tình trạng vận hành</label>
              <input
                type="text"
                disabled={!isEditingOps}
                value={draft.operationalSpecs.operationalStatus}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalSpecs: {
                      ...draft.operationalSpecs,
                      operationalStatus: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Ngày kiểm tra gần nhất</label>
              <input
                type="date"
                disabled={!isEditingOps}
                value={draft.operationalSpecs.lastInspectionDate}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalSpecs: {
                      ...draft.operationalSpecs,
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
                value={draft.operationalSpecs.operationalNotes}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalSpecs: {
                      ...draft.operationalSpecs,
                      operationalNotes: e.target.value,
                    },
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg bg-[#0F1B2E] border border-slate-700/80 text-slate-100 disabled:opacity-75 leading-relaxed"
              />
            </div>

            {isEditingOps && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleSave(draft, 'Đã lưu thông số vận hành đường dây.');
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
                    setDraft(structuredClone(route));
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
            title={`Hình ảnh thực tế tuyến ${draft.code}`}
            images={draft.images}
            readImageFile={readImageFile}
            onSaveImages={(nextImages, msg) =>
              handleSave({ ...draft, images: nextImages }, msg)
            }
            onOpenLightbox={onOpenLightbox}
          />
        )}

        {/* TAB 5: ĐỢT KIỂM TRA (GỘP ẢNH KIỂM TRA + KIỂM TRA + MÔ TẢ) */}
        {activeTab === 'inspections' && (
          <InspectionBatchSection
            inspections={draft.inspections}
            entityLabel={draft.code}
            defaults={{
              managementUnit: draft.managementUnit,
              feederLine: draft.name,
              fromPosition: draft.technicalSpecs.startPoint,
              toPosition: draft.technicalSpecs.endPoint,
            }}
            suggestions={{
              managementUnits: [
                draft.managementUnit,
                ...routes.map((r) => r.managementUnit),
              ],
              positions: towers
                .filter((t) => t.routeId === draft.id)
                .sort((a, b) => a.order - b.order)
                .map((t) =>
                  t.code === 'Xà Pooc tích'
                    ? `Xà Pooc tích (${t.id.endsWith('-CT') ? 'CT' : 'OPY'})`
                    : t.code,
                ),
              feederLines: [draft.name, ...routes.map((r) => r.name)],
            }}
            readImageFile={readImageFile}
            onChangeInspections={(next, msg) => handleSave({ ...draft, inspections: next }, msg)}
            onOpenLightbox={onOpenLightbox}
          />
        )}

        {/* TAB 6: LƯU Ý VÀ TỒN TẠI */}
        {activeTab === 'defects' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Lưu ý và tồn tại ({draft.defects.length})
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
                    placeholder="Hành lang tuyến, dây dẫn, sứ cách điện, cây cối vi phạm..."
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
                    onChange={(e) => setDefStatus(e.target.value as DefectResolutionStatus)}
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
                      handleSave(
                        { ...draft, defects: [rec, ...draft.defects] },
                        'Đã ghi nhận tồn tại đường dây.',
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

            {draft.defects.length === 0 ? (
              <div className="py-8 text-center text-slate-400 border border-dashed border-slate-800 rounded-lg">
                Chưa có lưu ý hoặc tồn tại nào trên tuyến này.
              </div>
            ) : (
              <div className="space-y-2.5">
                {draft.defects.map((def) => (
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
                          handleSave(
                            { ...draft, defects: draft.defects.filter((d) => d.id !== def.id) },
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
                          handleSave(
                            {
                              ...draft,
                              defects: draft.defects.map((d) =>
                                d.id === def.id ? { ...d, resolutionStatus: nextStatus } : d,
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

        {/* TAB 7: KHOẢNG CỘT & DANH SÁCH CỘT */}
        {activeTab === 'spans' && (
          <div className="space-y-4 text-xs">
            {spanData && (
              <div className="rounded-lg bg-[#0F1B2E] border border-slate-800 overflow-hidden">
                <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
                  <span className="font-semibold text-slate-200">Chiều dài các khoảng</span>
                  <span className="font-mono-tabular text-sky-400 font-semibold">
                    Tổng: {spanData.totalLabel}
                  </span>
                </div>
                <div className="divide-y divide-slate-800/70">
                  {spanData.spans.map((s) => (
                    <div
                      key={s.fromTo}
                      className="px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-300">{s.fromTo}</span>
                      <span className="font-mono-tabular text-slate-100 shrink-0">
                        {s.lengthMeters} m
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Danh sách vị trí cột thuộc tuyến ({routeTowers.length})
                </span>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {routeTowers.filter((t) => t.latitude !== null && t.longitude !== null).length}/
                  {routeTowers.length} có tọa độ
                </span>
              </div>
              {routeTowers.map((t) => {
                const towerDisplay =
                  t.code === 'Xà Pooc tích'
                    ? `Xà Pooc tích (${t.id.endsWith('-CT') ? 'CT' : 'OPY'})`
                    : t.name;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTower(t)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0F1B2E] hover:bg-slate-800/80 border border-slate-800 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{towerDisplay}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {t.technicalSpecs.towerType || 'Chưa cập nhật loại cột'}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono-tabular shrink-0 ${
                        t.latitude !== null && t.longitude !== null
                          ? 'text-sky-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {t.latitude !== null && t.longitude !== null ? 'Mở' : 'Chưa tọa độ'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
