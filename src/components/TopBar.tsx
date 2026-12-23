import React, { useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Cloud,
  Database,
  HardDriveDownload,
  Maximize,
  Minimize,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
  Zap,
} from 'lucide-react';
import { Facility, PowerLineRoute, Tower, UserRole } from '../types/gis';

export type TopBarCloudStatus =
  | 'disconnected'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'empty'
  | 'error'
  | 'offline'
  | 'pending-approval'
  | 'revoked';

interface TopBarProps {
  facilities: Facility[];
  routes: PowerLineRoute[];
  towers: Tower[];
  isSidebarOpen: boolean;
  isFullscreen: boolean;
  totalInspections: number;
  cloudStatus: TopBarCloudStatus;
  userRole?: UserRole | null;
  pendingApprovalCount?: number;
  onToggleSidebar: () => void;
  onToggleFullscreen: () => void;
  onOpenInspections: () => void;
  onOpenDataManager: () => void;
  onOpenCloudSync: () => void;
  onOpenBackupModal: () => void;
  onSelectFacility: (facility: Facility) => void;
  onSelectRoute: (route: PowerLineRoute) => void;
  onSelectTower: (tower: Tower) => void;
}

type SearchMatch =
  | { kind: 'facility'; item: Facility; label: string; sub: string }
  | { kind: 'route'; item: PowerLineRoute; label: string; sub: string }
  | { kind: 'tower'; item: Tower; label: string; sub: string };

export const TopBar: React.FC<TopBarProps> = ({
  facilities,
  routes,
  towers,
  isSidebarOpen,
  isFullscreen,
  totalInspections,
  cloudStatus,
  userRole = null,
  pendingApprovalCount = 0,
  onToggleSidebar,
  onToggleFullscreen,
  onOpenInspections,
  onOpenDataManager,
  onOpenCloudSync,
  onOpenBackupModal,
  onSelectFacility,
  onSelectRoute,
  onSelectTower,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const routeMap = useMemo(() => new Map(routes.map((r) => [r.id, r.name])), [routes]);

  const matches = useMemo<SearchMatch[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const results: SearchMatch[] = [];

    towers.forEach((t) => {
      const routeName = routeMap.get(t.routeId) ?? t.routeId;
      const haystack = `${t.code} ${t.name} ${routeName} ${t.technicalSpecs.towerType} ${t.managementUnit}`.toLowerCase();
      if (haystack.includes(q)) {
        const towerLabel =
          t.code === 'Xà Pooc tích'
            ? `Xà Pooc tích (${t.id.endsWith('-CT') ? 'CT' : 'OPY'})`
            : `Trụ ${t.code}`;
        results.push({
          kind: 'tower',
          item: t,
          label: towerLabel,
          sub:
            t.latitude !== null && t.longitude !== null
              ? `${routeName} · ${t.latitude.toFixed(5)}, ${t.longitude.toFixed(5)}`
              : `${routeName} · Chưa cập nhật tọa độ`,
        });
      }
    });

    facilities.forEach((f) => {
      const haystack = `${f.code} ${f.name} ${f.description}`.toLowerCase();
      if (haystack.includes(q)) {
        results.push({
          kind: 'facility',
          item: f,
          label: f.name,
          sub: `Công trình · ${f.code}`,
        });
      }
    });

    routes.forEach((r) => {
      const haystack = `${r.code} ${r.name} ${r.description}`.toLowerCase();
      if (haystack.includes(q)) {
        results.push({
          kind: 'route',
          item: r,
          label: r.name,
          sub: `Tuyến đường dây 500 kV`,
        });
      }
    });

    return results.slice(0, 12);
  }, [query, towers, facilities, routes, routeMap]);

  return (
    <header className="h-14 shrink-0 bg-[#0A1322] border-b border-slate-800/90 px-3 lg:px-4 flex items-center justify-between gap-4 z-40">
      {/* Left: Brand & System Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={isSidebarOpen ? 'Ẩn danh mục quản lý' : 'Hiển thị danh mục quản lý'}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isSidebarOpen ? (
            <PanelLeftClose className="w-4 h-4 text-sky-400" />
          ) : (
            <PanelLeftOpen className="w-4 h-4 text-sky-400" />
          )}
          <span className="hidden sm:inline">{isSidebarOpen ? 'Ẩn danh sách' : 'Hiện danh sách'}</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 flex items-center justify-center shadow-md shrink-0">
            <Zap className="w-4 h-4 text-white" />
          </div>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="font-display font-bold text-sm lg:text-base tracking-tight text-white whitespace-nowrap shrink-0">
              IALY 3D GIS
            </span>
            <span className="hidden xl:inline text-slate-600" aria-hidden="true">
              |
            </span>
            <span className="hidden xl:inline text-xs font-medium text-slate-300 tracking-wide truncate">
              QUẢN LÝ CÔNG TRÌNH VÀ ĐƯỜNG DÂY 500 kV
            </span>
          </div>
        </div>
      </div>

      {/* Center: Quick Search */}
      <div ref={containerRef} className="relative flex-1 max-w-md">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={query}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 180)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm mã trụ (1L1, 2L1, VT1, Xà Pooc tích), tuyến..."
            className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#0F1B2E] border border-slate-700/80 focus:border-sky-500 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2.5 text-slate-400 hover:text-white cursor-pointer"
              aria-label="Xóa tìm kiếm"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {focused && query.trim() !== '' && (
          <div className="absolute left-0 right-0 mt-1.5 rounded-lg bg-[#0C1524] border border-slate-700 shadow-2xl overflow-hidden z-50 max-h-80 overflow-y-auto">
            {matches.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-400">
                Không tìm thấy kết quả phù hợp cho &ldquo;{query}&rdquo;.
              </div>
            ) : (
              matches.map((m, idx) => (
                <button
                  key={`${m.kind}-${idx}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (m.kind === 'tower') onSelectTower(m.item);
                    if (m.kind === 'facility') onSelectFacility(m.item);
                    if (m.kind === 'route') onSelectRoute(m.item);
                    setQuery('');
                    setFocused(false);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-slate-800/80 border-b border-slate-800/70 last:border-b-0 flex flex-col gap-0.5 cursor-pointer"
                >
                  <span className="text-xs font-semibold text-white">{m.label}</span>
                  <span className="text-[11px] text-slate-400 font-mono-tabular truncate">
                    {m.sub}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right: Functional Action Buttons */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenInspections}
          title="Quản lý đợt kiểm tra, tải ảnh và xuất file Word"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-200 hover:text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ClipboardList className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden md:inline">
            {totalInspections > 0 ? `Đợt kiểm tra (${totalInspections})` : 'Đợt kiểm tra'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenDataManager}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="w-3.5 h-3.5 text-sky-400" />
          <span className="hidden md:inline">Quản lý dữ liệu</span>
        </button>

        <button
          type="button"
          onClick={onOpenCloudSync}
          title="Đồng bộ đám mây trực tiếp nhiều máy & quản lý phân quyền"
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
            cloudStatus === 'synced'
              ? 'border-emerald-500/50 text-emerald-200'
              : cloudStatus === 'syncing' || cloudStatus === 'connecting'
                ? 'border-sky-500/50 text-sky-200'
                : cloudStatus === 'offline' || cloudStatus === 'pending-approval'
                  ? 'border-amber-500/50 text-amber-200'
                  : cloudStatus === 'error' || cloudStatus === 'revoked'
                    ? 'border-red-500/50 text-red-200'
                    : 'border-slate-700/80 text-slate-200'
          }`}
        >
          <Cloud
            className={`w-3.5 h-3.5 ${
              cloudStatus === 'synced'
                ? 'text-emerald-400'
                : cloudStatus === 'syncing' || cloudStatus === 'connecting'
                  ? 'text-sky-400'
                  : cloudStatus === 'offline' || cloudStatus === 'pending-approval'
                    ? 'text-amber-400'
                    : cloudStatus === 'error' || cloudStatus === 'revoked'
                      ? 'text-red-400'
                      : 'text-slate-400'
            }`}
          />
          <span className="hidden md:inline">
            {cloudStatus === 'synced'
              ? 'Đã đồng bộ'
              : cloudStatus === 'syncing'
                ? 'Đang đồng bộ'
                : cloudStatus === 'offline'
                  ? 'Ngoại tuyến'
                  : cloudStatus === 'pending-approval'
                    ? 'Chờ duyệt'
                    : cloudStatus === 'revoked'
                      ? 'Đã thu hồi'
                      : cloudStatus === 'error'
                        ? 'Lỗi đồng bộ'
                        : 'Đồng bộ đám mây'}
          </span>
          {userRole && cloudStatus !== 'disconnected' && (
            <span
              className={`hidden lg:inline px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                userRole === 'admin'
                  ? 'bg-amber-500/20 text-amber-300'
                  : userRole === 'editor'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-slate-700 text-slate-300'
              }`}
            >
              {userRole === 'admin'
                ? 'Admin'
                : userRole === 'editor'
                  ? 'Nhập liệu'
                  : 'Chỉ xem'}
            </span>
          )}
          {pendingApprovalCount > 0 && (
            <span
              title={`${pendingApprovalCount} tài khoản đang chờ Admin duyệt`}
              className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold leading-none"
            >
              +{pendingApprovalCount} duyệt
            </span>
          )}
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              cloudStatus === 'synced'
                ? 'bg-emerald-400'
                : cloudStatus === 'syncing' || cloudStatus === 'connecting'
                  ? 'bg-sky-400 animate-pulse'
                  : cloudStatus === 'empty' ||
                      cloudStatus === 'offline' ||
                      cloudStatus === 'pending-approval'
                    ? 'bg-amber-400'
                    : cloudStatus === 'error' || cloudStatus === 'revoked'
                      ? 'bg-red-400'
                      : 'bg-slate-500'
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={onOpenBackupModal}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          <HardDriveDownload className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden md:inline">Sao lưu dữ liệu</span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize className="w-3.5 h-3.5" />
          ) : (
            <Maximize className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">
            {isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}
          </span>
        </button>
      </div>
    </header>
  );
};
