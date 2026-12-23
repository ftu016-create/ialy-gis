import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Facility,
  GisDataset,
  PowerLineRoute,
  Tower,
  TowerStatus,
} from '../types/gis';
import { exportDatasetToExcelXml, exportTowersToCsv } from '../utils/exportBackup';
import {
  DOUBLE_TENSION_ACCESSORIES,
  GROUND_WIRE_ACCESSORIES,
  IALY_GENERAL_SPECS,
  IMR_575_EQUIPMENT,
  JUMPER_SUSPENSION_ACCESSORIES,
  ROUTE_SPANS,
} from '../data/technicalData';
import { createEmptyRoute } from '../data/initialData';

interface DataManagerModalProps {
  dataset: GisDataset;
  initialSection?: 'towers' | 'routes' | 'facilities';
  initialShowAddTower?: boolean;
  initialShowAddRoute?: boolean;
  canEdit?: boolean;
  canDeleteInfra?: boolean;
  onClose: () => void;
  onAddTower: (tower: Tower) => void;
  onDeleteTower: (tower: Tower) => void;
  onSelectTower: (tower: Tower) => void;
  onAddRoute: (route: PowerLineRoute) => void;
  onSelectRoute?: (route: PowerLineRoute) => void;
  onDeleteRoute?: (route: PowerLineRoute) => void;
  onUpdateFacility: (facility: Facility) => void;
  onOpenLightbox?: (src: string, caption?: string) => void;
}

export const DataManagerModal: React.FC<DataManagerModalProps> = ({
  dataset,
  initialSection = 'towers',
  initialShowAddTower = false,
  initialShowAddRoute = false,
  canEdit = true,
  canDeleteInfra = true,
  onClose,
  onAddTower,
  onDeleteTower,
  onSelectTower,
  onAddRoute,
  onSelectRoute,
  onDeleteRoute,
  onUpdateFacility,
  onOpenLightbox,
}) => {
  const [section, setSection] = useState<'towers' | 'routes' | 'facilities'>(initialSection);
  const [routeFilter, setRouteFilter] = useState<string>('Tất cả');
  const [statusFilter, setStatusFilter] = useState<string>('Tất cả');
  const [searchText, setSearchText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteRouteId, setConfirmDeleteRouteId] = useState<string | null>(null);

  // Add tower form
  const [showAddTower, setShowAddTower] = useState(initialShowAddTower);
  const [newTowerCode, setNewTowerCode] = useState('');
  const [newTowerName, setNewTowerName] = useState('');
  const [newTowerRouteId, setNewTowerRouteId] = useState(dataset.routes[0]?.id ?? '1L');
  const [newTowerOrder, setNewTowerOrder] = useState('9');
  const [newTowerLat, setNewTowerLat] = useState('');
  const [newTowerLon, setNewTowerLon] = useState('');
  const [towerFormError, setTowerFormError] = useState<string | null>(null);

  // Add route form
  const [showAddRoute, setShowAddRoute] = useState(initialShowAddRoute);
  const [newRouteCode, setNewRouteCode] = useState('');
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteColor, setNewRouteColor] = useState('#22D3EE');
  const [newRouteDesc, setNewRouteDesc] = useState('');
  const [routeFormError, setRouteFormError] = useState<string | null>(null);

  // Edit facility inline
  const [editingFacId, setEditingFacId] = useState<string | null>(null);
  const [facDraft, setFacDraft] = useState<Facility | null>(null);

  const routeMap = useMemo(
    () => new Map(dataset.routes.map((r) => [r.id, r])),
    [dataset.routes],
  );

  const filteredTowers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return dataset.towers.filter((t) => {
      if (routeFilter !== 'Tất cả' && t.routeId !== routeFilter) return false;
      if (statusFilter !== 'Tất cả' && t.status !== statusFilter) return false;
      if (q && !`${t.code} ${t.name} ${t.managementUnit}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [dataset.towers, routeFilter, statusFilter, searchText]);

  const handleCreateTower = () => {
    const code = newTowerCode.trim();
    if (!code) {
      setTowerFormError('Vui lòng nhập mã trụ.');
      return;
    }
    if (dataset.towers.some((t) => t.code.toLowerCase() === code.toLowerCase())) {
      setTowerFormError(`Mã trụ "${code}" đã tồn tại.`);
      return;
    }

    let lat: number | null = null;
    let lon: number | null = null;
    if (newTowerLat.trim() !== '' || newTowerLon.trim() !== '') {
      const parsedLat = Number(newTowerLat.trim());
      const parsedLon = Number(newTowerLon.trim());
      if (
        !Number.isFinite(parsedLat) ||
        !Number.isFinite(parsedLon) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        parsedLon < -180 ||
        parsedLon > 180
      ) {
        setTowerFormError('Tọa độ Vĩ độ / Kinh độ không hợp lệ.');
        return;
      }
      lat = parsedLat;
      lon = parsedLon;
    }

    const orderNum = Number(newTowerOrder) || dataset.towers.length + 1;
    const status: TowerStatus =
      lat !== null && lon !== null ? 'Đang cập nhật hồ sơ' : 'Chưa cập nhật tọa độ';

    const created: Tower = {
      id: `${code}-${Date.now()}`,
      code,
      name: newTowerName.trim() || `Trụ ${code}`,
      routeId: newTowerRouteId,
      order: orderNum,
      latitude: lat,
      longitude: lon,
      managementUnit: '',
      updatedAt: new Date().toISOString().slice(0, 10),
      status,
      technicalSpecs: {
        towerType: '',
        height: '',
        material: '',
        foundationType: '',
        circuits: '',
        conductorInfo: '',
        insulatorInfo: '',
        technicalNotes: '',
      },
      operationalSpecs: {
        voltage: '',
        operationalStatus: '',
        lastInspectionDate: '',
        operationalNotes: '',
      },
      images: [],
      inspections: [],
      defects: [],
    };

    onAddTower(created);
    setNewTowerCode('');
    setNewTowerName('');
    setNewTowerLat('');
    setNewTowerLon('');
    setTowerFormError(null);
    setShowAddTower(false);
  };

  const handleCreateRoute = () => {
    const code = newRouteCode.trim();
    const name = newRouteName.trim();
    if (!code || !name) {
      setRouteFormError('Vui lòng nhập đầy đủ mã tuyến và tên tuyến.');
      return;
    }
    if (dataset.routes.some((r) => r.id.toLowerCase() === code.toLowerCase())) {
      setRouteFormError(`Tuyến "${code}" đã tồn tại.`);
      return;
    }
    onAddRoute(
      createEmptyRoute({
        id: code,
        code,
        name,
        colorHex: newRouteColor,
        description: newRouteDesc.trim() || `Tuyến đường dây ${name}`,
      }),
    );
    setNewRouteCode('');
    setNewRouteName('');
    setNewRouteDesc('');
    setRouteFormError(null);
    setShowAddRoute(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] bg-[#0A1322] border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Quản lý dữ liệu công trình, tuyến và trụ điện
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
              Tổng cộng: {dataset.facilities.length} công trình · {dataset.routes.length} tuyến ·{' '}
              {dataset.towers.length} trụ (
              {dataset.towers.filter((t) => t.latitude !== null && t.longitude !== null).length} có tọa độ)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportTowersToCsv(filteredTowers, dataset.routes)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-slate-100 font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              Xuất CSV
            </button>
            <button
              type="button"
              onClick={() => exportDatasetToExcelXml(dataset)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs text-white font-medium cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Xuất Excel
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Đóng quản lý dữ liệu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-Navigation */}
        <div className="px-5 py-2.5 border-b border-slate-800 bg-[#080F1B] flex items-center gap-2">
          {(
            [
              { id: 'towers', label: `Danh sách trụ (${dataset.towers.length})` },
              { id: 'routes', label: `Tuyến đường dây (${dataset.routes.length})` },
              { id: 'facilities', label: `Công trình (${dataset.facilities.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                section === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {section === 'towers' && (
            <>
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative min-w-[200px] flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Tìm mã trụ, tên trụ..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0F1B2E] border border-slate-700 text-xs text-slate-100"
                    />
                  </div>
                  <select
                    value={routeFilter}
                    onChange={(e) => setRouteFilter(e.target.value)}
                    className="h-9 px-3 rounded-lg bg-[#0F1B2E] border border-slate-700 text-xs text-slate-100"
                  >
                    <option value="Tất cả">Tất cả tuyến</option>
                    {dataset.routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-9 px-3 rounded-lg bg-[#0F1B2E] border border-slate-700 text-xs text-slate-100"
                  >
                    <option value="Tất cả">Tất cả trạng thái</option>
                    <option value="Đang cập nhật hồ sơ">Đang cập nhật hồ sơ</option>
                    <option value="Đã hoàn thiện hồ sơ">Đã hoàn thiện hồ sơ</option>
                    <option value="Chưa cập nhật tọa độ">Chưa cập nhật tọa độ</option>
                    <option value="Cần kiểm tra">Cần kiểm tra</option>
                  </select>
                </div>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowAddTower((v) => !v)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm trụ mới
                  </button>
                )}
              </div>

              {canEdit && showAddTower && (
                <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-700 space-y-3 text-xs">
                  <div className="font-semibold text-white">Thêm trụ điện mới</div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">Mã trụ *</label>
                      <input
                        type="text"
                        value={newTowerCode}
                        onChange={(e) => setNewTowerCode(e.target.value)}
                        placeholder="VD: 1L7"
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Tên trụ</label>
                      <input
                        type="text"
                        value={newTowerName}
                        onChange={(e) => setNewTowerName(e.target.value)}
                        placeholder="VD: Trụ 1L7"
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Thuộc tuyến *</label>
                      <select
                        value={newTowerRouteId}
                        onChange={(e) => setNewTowerRouteId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100"
                      >
                        {dataset.routes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Thứ tự trên tuyến</label>
                      <input
                        type="number"
                        value={newTowerOrder}
                        onChange={(e) => setNewTowerOrder(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Vĩ độ (để trống nếu chưa có)</label>
                      <input
                        type="text"
                        value={newTowerLat}
                        onChange={(e) => setNewTowerLat(e.target.value)}
                        placeholder="VD: 14.2100000"
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Kinh độ (để trống nếu chưa có)</label>
                      <input
                        type="text"
                        value={newTowerLon}
                        onChange={(e) => setNewTowerLon(e.target.value)}
                        placeholder="VD: 107.8050000"
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                      />
                    </div>
                  </div>
                  {towerFormError && <div className="text-red-400">{towerFormError}</div>}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCreateTower}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                    >
                      Lưu trụ mới
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddTower(false)}
                      className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}

              {/* Table */}
              <div className="rounded-xl border border-slate-800 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#0F1B2E] text-slate-300 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Mã trụ</th>
                      <th className="py-2.5 px-3 font-semibold">Tuyến</th>
                      <th className="py-2.5 px-3 font-semibold">Vĩ độ</th>
                      <th className="py-2.5 px-3 font-semibold">Kinh độ</th>
                      <th className="py-2.5 px-3 font-semibold">Trạng thái</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredTowers.map((tower) => {
                      const route = routeMap.get(tower.routeId);
                      const hasCoords = tower.latitude !== null && tower.longitude !== null;
                      return (
                        <tr key={tower.id} className="hover:bg-slate-900/60">
                          <td className="py-2 px-3 font-mono-tabular font-semibold text-white">
                            {tower.code}
                          </td>
                          <td className="py-2 px-3 text-slate-300">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: route?.colorHex ?? '#38BDF8' }}
                              />
                              {route?.code ?? tower.routeId}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono-tabular text-slate-300">
                            {hasCoords ? tower.latitude : '—'}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular text-slate-300">
                            {hasCoords ? tower.longitude : '—'}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={
                                hasCoords ? 'text-sky-300' : 'text-amber-400 font-medium'
                              }
                            >
                              {tower.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTower(tower);
                                  onClose();
                                }}
                                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                              >
                                Mở hồ sơ
                              </button>
                              {canDeleteInfra &&
                                (confirmDeleteId === tower.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteTower(tower);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                                  >
                                    Xác nhận xóa
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(tower.id)}
                                    className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                                    title="Xóa trụ"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {section === 'routes' && (
            <div className="space-y-4 text-xs">
              {canEdit && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAddRoute((v) => !v)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm tuyến đường dây
                  </button>
                </div>
              )}

              {canEdit && showAddRoute && (
                <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-700 space-y-3">
                  <div className="font-semibold text-white">Thêm tuyến đường dây mới</div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">Mã tuyến *</label>
                      <input
                        type="text"
                        value={newRouteCode}
                        onChange={(e) => setNewRouteCode(e.target.value)}
                        placeholder="VD: T4"
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Tên tuyến *</label>
                      <input
                        type="text"
                        value={newRouteName}
                        onChange={(e) => setNewRouteName(e.target.value)}
                        placeholder="VD: T4 – Dự phòng 500 kV"
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Màu hiển thị</label>
                      <input
                        type="color"
                        value={newRouteColor}
                        onChange={(e) => setNewRouteColor(e.target.value)}
                        className="w-full h-9 rounded-lg bg-[#0A1322] border border-slate-700 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Mô tả tuyến</label>
                    <input
                      type="text"
                      value={newRouteDesc}
                      onChange={(e) => setNewRouteDesc(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-slate-100"
                    />
                  </div>
                  {routeFormError && <div className="text-red-400">{routeFormError}</div>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCreateRoute}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                    >
                      Lưu tuyến mới
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddRoute(false)}
                      className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {dataset.routes.map((r) => {
                  const spanData = ROUTE_SPANS[r.id];
                  return (
                    <div
                      key={r.id}
                      className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <span
                            className="w-4 h-4 rounded mt-0.5 shrink-0"
                            style={{ backgroundColor: r.colorHex }}
                          />
                          <div>
                            <div className="font-semibold text-white">{r.name}</div>
                            <div className="text-slate-400 mt-0.5">{r.description}</div>
                            <div className="text-[11px] text-sky-300/90 mt-1 font-mono-tabular">
                              {dataset.towers.filter((t) => t.routeId === r.id).length} vị trí
                              {spanData
                                ? ` · ${spanData.totalLabel}`
                                : r.technicalSpecs.totalLengthKm
                                  ? ` · ${r.technicalSpecs.totalLengthKm}`
                                  : ''}
                              {' · '}
                              {r.images.length} ảnh · {r.inspections.length} đợt KT · {r.defects.length} tồn tại
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {onSelectRoute && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectRoute(r);
                                onClose();
                              }}
                              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                            >
                              Mở hồ sơ
                            </button>
                          )}
                          {canDeleteInfra &&
                            onDeleteRoute &&
                            (confirmDeleteRouteId === r.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteRoute(r);
                                  setConfirmDeleteRouteId(null);
                                }}
                                className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                              >
                                Xác nhận xóa
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRouteId(r.id)}
                                className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                                title="Xóa tuyến đường dây"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </div>

                      {spanData && (
                        <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                          {spanData.spans.map((s) => (
                            <div
                              key={s.fromTo}
                              className="px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <span className="text-slate-300 truncate">{s.fromTo}</span>
                              <span className="font-mono-tabular text-slate-100 shrink-0">
                                {s.lengthMeters} m
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Technical Summary: ĐDK 1L & ĐDK 2L */}
              <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                <div className="text-sm font-semibold text-white">
                  1. Thông số kỹ thuật ĐDK 500kV Nhà máy Thủy điện Ialy (ĐDK 1L &amp; ĐDK 2L)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {IALY_GENERAL_SPECS.map((item) => (
                    <div
                      key={item.label}
                      className="px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-800/80 flex flex-col gap-0.5"
                    >
                      <span className="text-[11px] text-slate-400">{item.label}</span>
                      <span className="text-slate-100">{item.value}</span>
                    </div>
                  ))}
                </div>

                {/* Phụ kiện chuỗi cách điện */}
                <div className="space-y-3 pt-2">
                  <div className="font-semibold text-sky-300">
                    d) Chuỗi cách điện dây dẫn kiểu néo kép (F300/195)
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[#0A1322] text-slate-300">
                        <tr>
                          <th className="py-1.5 px-2.5">Stt</th>
                          <th className="py-1.5 px-2.5">Tên phụ kiện</th>
                          <th className="py-1.5 px-2.5">Ký mã hiệu</th>
                          <th className="py-1.5 px-2.5">SL</th>
                          <th className="py-1.5 px-2.5">Vật liệu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {DOUBLE_TENSION_ACCESSORIES.map((row) => (
                          <tr key={row.stt} className="hover:bg-slate-900/50">
                            <td className="py-1.5 px-2.5 font-mono-tabular text-slate-400">{row.stt}</td>
                            <td className="py-1.5 px-2.5 text-slate-200">{row.name}</td>
                            <td className="py-1.5 px-2.5 font-mono-tabular text-slate-300">{row.code}</td>
                            <td className="py-1.5 px-2.5 font-mono-tabular text-slate-200">{row.quantity}</td>
                            <td className="py-1.5 px-2.5 text-slate-400">{row.material}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-2">
                      <div className="font-semibold text-sky-300">
                        e) Chuỗi cách điện dây dẫn kiểu đỡ lèo (F70/127)
                      </div>
                      <div className="overflow-x-auto rounded-lg border border-slate-800">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-[#0A1322] text-slate-300">
                            <tr>
                              <th className="py-1.5 px-2">Stt</th>
                              <th className="py-1.5 px-2">Tên phụ kiện</th>
                              <th className="py-1.5 px-2">Ký hiệu</th>
                              <th className="py-1.5 px-2">SL</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {JUMPER_SUSPENSION_ACCESSORIES.map((row) => (
                              <tr key={row.stt}>
                                <td className="py-1 px-2 font-mono-tabular text-slate-400">{row.stt}</td>
                                <td className="py-1 px-2 text-slate-200">{row.name}</td>
                                <td className="py-1 px-2 font-mono-tabular text-slate-300">{row.code}</td>
                                <td className="py-1 px-2 font-mono-tabular text-slate-200">{row.quantity}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div
                        className="rounded-lg overflow-hidden border border-slate-800 bg-white/95 p-2 cursor-zoom-in"
                        onClick={() =>
                          onOpenLightbox?.(
                            '/assets/hinh2_do_leo.png',
                            'Hình 2: Chuỗi cách điện dây dẫn kiểu đỡ lèo',
                          )
                        }
                      >
                        <img
                          src="/assets/hinh2_do_leo.png"
                          alt="Hình 2: Chuỗi cách điện dây dẫn kiểu đỡ lèo"
                          className="w-full max-h-56 object-contain mx-auto"
                        />
                        <div className="text-center text-[11px] text-slate-700 font-medium pt-1">
                          Hình 2: Chuỗi cách điện dây dẫn kiểu đỡ lèo
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="font-semibold text-sky-300">
                        f) Chuỗi cách điện dây chống sét (F120P/146)
                      </div>
                      <div className="overflow-x-auto rounded-lg border border-slate-800">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-[#0A1322] text-slate-300">
                            <tr>
                              <th className="py-1.5 px-2">Stt</th>
                              <th className="py-1.5 px-2">Tên phụ kiện</th>
                              <th className="py-1.5 px-2">Ký hiệu</th>
                              <th className="py-1.5 px-2">SL</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {GROUND_WIRE_ACCESSORIES.map((row) => (
                              <tr key={row.stt}>
                                <td className="py-1 px-2 font-mono-tabular text-slate-400">{row.stt}</td>
                                <td className="py-1 px-2 text-slate-200">{row.name}</td>
                                <td className="py-1 px-2 font-mono-tabular text-slate-300">{row.code}</td>
                                <td className="py-1 px-2 font-mono-tabular text-slate-200">{row.quantity}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div
                        className="rounded-lg overflow-hidden border border-slate-800 bg-white/95 p-2 cursor-zoom-in"
                        onClick={() =>
                          onOpenLightbox?.(
                            '/assets/hinh3_chong_set.png',
                            'Hình 3: Chuỗi cách điện dây chống sét',
                          )
                        }
                      >
                        <img
                          src="/assets/hinh3_chong_set.png"
                          alt="Hình 3: Chuỗi cách điện dây chống sét"
                          className="w-full max-h-56 object-contain mx-auto"
                        />
                        <div className="text-center text-[11px] text-slate-700 font-medium pt-1">
                          Hình 3: Chuỗi cách điện dây chống sét
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Technical Summary: ĐDK 575 */}
              <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                <div className="text-sm font-semibold text-white">
                  2. Thông số kỹ thuật ĐDK 500kV (ĐD 575) Nhà máy Thủy điện Ialy mở rộng
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#0A1322] text-slate-300">
                      <tr>
                        <th className="py-2 px-3">Stt</th>
                        <th className="py-2 px-3">Tên thiết bị</th>
                        <th className="py-2 px-3">Thông số kỹ thuật</th>
                        <th className="py-2 px-3">Đơn vị</th>
                        <th className="py-2 px-3 text-right">Số lượng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {IMR_575_EQUIPMENT.map((row, idx) => (
                        <tr key={`${row.stt}-${idx}`} className="hover:bg-slate-900/50">
                          <td className="py-1.5 px-3 font-mono-tabular text-slate-400">{row.stt}</td>
                          <td className="py-1.5 px-3 text-slate-200 font-medium">{row.name}</td>
                          <td className="py-1.5 px-3 text-slate-300">{row.spec}</td>
                          <td className="py-1.5 px-3 text-slate-400">{row.unit}</td>
                          <td className="py-1.5 px-3 font-mono-tabular text-slate-100 text-right">
                            {row.quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {section === 'facilities' && (
            <div className="space-y-3 text-xs">
              {dataset.facilities.map((fac) => {
                const isEditing = editingFacId === fac.id && facDraft;
                return (
                  <div
                    key={fac.id}
                    className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-slate-400 mb-1">Tên công trình</label>
                            <input
                              type="text"
                              value={facDraft.name}
                              onChange={(e) =>
                                setFacDraft({ ...facDraft, name: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-1">Đơn vị quản lý</label>
                            <input
                              type="text"
                              value={facDraft.managementUnit}
                              onChange={(e) =>
                                setFacDraft({ ...facDraft, managementUnit: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-1">Vĩ độ</label>
                            <input
                              type="number"
                              step="any"
                              value={facDraft.latitude}
                              onChange={(e) =>
                                setFacDraft({
                                  ...facDraft,
                                  latitude: Number(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 mb-1">Kinh độ</label>
                            <input
                              type="number"
                              step="any"
                              value={facDraft.longitude}
                              onChange={(e) =>
                                setFacDraft({
                                  ...facDraft,
                                  longitude: Number(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100 font-mono-tabular"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Mô tả</label>
                          <textarea
                            rows={2}
                            value={facDraft.description}
                            onChange={(e) =>
                              setFacDraft({ ...facDraft, description: e.target.value })
                            }
                            className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateFacility({
                                ...facDraft,
                                updatedAt: new Date().toISOString().slice(0, 10),
                              });
                              setEditingFacId(null);
                              setFacDraft(null);
                            }}
                            className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                          >
                            Lưu công trình
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFacId(null);
                              setFacDraft(null);
                            }}
                            className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-xs"
                              style={{ backgroundColor: fac.colorHex }}
                            />
                            <span className="font-semibold text-white">{fac.name}</span>
                            <span className="font-mono-tabular text-slate-400">
                              ({fac.code})
                            </span>
                          </div>
                          <div className="text-slate-300">{fac.description}</div>
                          <div className="font-mono-tabular text-slate-400">
                            Tọa độ: {fac.latitude}, {fac.longitude} · Đơn vị: {fac.managementUnit}
                          </div>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFacId(fac.id);
                              setFacDraft(structuredClone(fac));
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Cập nhật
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
      </div>
    </div>
  );
};
