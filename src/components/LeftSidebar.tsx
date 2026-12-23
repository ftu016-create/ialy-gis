import React, { useMemo } from 'react';
import {
  Eye,
  EyeOff,
  MoreVertical,
  Plus,
  ZoomIn,
} from 'lucide-react';
import { Facility, PowerLineRoute, Tower } from '../types/gis';
import { computeRouteLengthMeters } from '../utils/geo';

function getSidebarFacilityLabel(fac: Facility): string {
  if (fac.id === 'CT-IALY' || fac.code === 'CT-IALY') return 'NMTĐ Ialy';
  if (fac.id === 'CT-IMR' || fac.code === 'CT-IMR') return 'NMTĐ Ialy MR';
  if (fac.id === 'CT-TBA500' || fac.code === 'CT-TBA500' || fac.code === 'CT-Trạm OPY 500KV') {
    return 'Trạm OPY 500kV';
  }
  return fac.name;
}

function getSidebarRouteLabel(route: PowerLineRoute): string {
  if (route.id === '1L') return 'ĐDK 1L';
  if (route.id === '2L') return 'ĐDK 2L';
  if (route.id === '575') return 'ĐDK 575';
  return route.code || route.name;
}

interface LeftSidebarProps {
  facilities: Facility[];
  routes: PowerLineRoute[];
  towers: Tower[];
  visibleFacilities: boolean;
  visibleRouteIds: Set<string>;
  selectedFacilityId: string | null;
  selectedRouteId: string | null;
  canAddRoute?: boolean;
  onToggleFacilities: () => void;
  onToggleRouteVisibility: (routeId: string) => void;
  onToggleAllRoutes: () => void;
  onSelectFacility: (facility: Facility) => void;
  onSelectRoute: (route: PowerLineRoute) => void;
  onZoomRoute: (route: PowerLineRoute) => void;
  onContextRoute: (route: PowerLineRoute, clientX: number, clientY: number) => void;
  onOpenAddRoute: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  facilities,
  routes,
  towers,
  visibleFacilities,
  visibleRouteIds,
  selectedFacilityId,
  selectedRouteId,
  canAddRoute = true,
  onToggleFacilities,
  onToggleRouteVisibility,
  onToggleAllRoutes,
  onSelectFacility,
  onSelectRoute,
  onZoomRoute,
  onContextRoute,
  onOpenAddRoute,
}) => {
  const allRoutesVisible = routes.every((r) => visibleRouteIds.has(r.id));

  const positionedCount = useMemo(
    () => towers.filter((t) => t.latitude !== null && t.longitude !== null).length,
    [towers],
  );

  return (
    <aside className="w-[300px] shrink-0 h-full bg-[#0A1322] border-r border-slate-800/90 flex flex-col overflow-hidden z-20">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between">
        <div>
          <h2 className="text-xs font-bold tracking-wider text-slate-200">
            DANH MỤC QUẢN LÝ
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5 font-mono-tabular">
            {facilities.length} công trình · {routes.length} tuyến · {positionedCount}/{towers.length} trụ có tọa độ
          </p>
        </div>
      </div>

      {/* Scrollable Groups */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
        {/* GROUP 1: CÔNG TRÌNH */}
        <section className="p-3">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-bold tracking-wider text-sky-400">
              1. CÔNG TRÌNH ({facilities.length})
            </h3>
            <button
              type="button"
              onClick={onToggleFacilities}
              title={visibleFacilities ? 'Ẩn lớp công trình' : 'Hiện lớp công trình'}
              className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
            >
              {visibleFacilities ? (
                <Eye className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>
          </div>

          <div className="space-y-1">
            {facilities.map((fac) => {
              const isSelected = selectedFacilityId === fac.id;
              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => onSelectFacility(fac)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg flex items-start gap-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-950/70 border border-blue-500/60 text-white'
                      : 'hover:bg-slate-800/70 border border-transparent text-slate-200'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs mt-1 shrink-0"
                    style={{ backgroundColor: fac.colorHex }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium leading-snug truncate">
                      {getSidebarFacilityLabel(fac)}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-tabular">
                      {fac.latitude.toFixed(4)}, {fac.longitude.toFixed(4)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* GROUP 2: TUYẾN ĐƯỜNG DÂY */}
        <section className="p-3">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-bold tracking-wider text-sky-400">
              2. TUYẾN ĐƯỜNG DÂY ({routes.length})
            </h3>
            <div className="flex items-center gap-1">
              {canAddRoute && (
                <button
                  type="button"
                  onClick={onOpenAddRoute}
                  title="Thêm tuyến đường dây mới"
                  className="p-1 rounded hover:bg-slate-800 text-sky-400 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleAllRoutes}
                title={allRoutesVisible ? 'Ẩn tất cả tuyến' : 'Hiện tất cả tuyến'}
                className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
              >
                {allRoutesVisible ? (
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {routes.map((route) => {
              const isVisible = visibleRouteIds.has(route.id);
              const isSelected = selectedRouteId === route.id;
              const routeTowers = towers.filter((t) => t.routeId === route.id);
              const lengthLabel =
                route.officialLengthKm !== undefined
                  ? `${route.officialLengthKm.toString().replace('.', ',')} km`
                  : `~${(computeRouteLengthMeters(towers, route) / 1000).toFixed(2)} km`;
              return (
                <div
                  key={route.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onContextRoute(route, e.clientX, e.clientY);
                  }}
                  className={`group rounded-lg flex items-center gap-1 px-2 py-1.5 transition-colors ${
                    isSelected
                      ? 'bg-blue-600/20 border border-blue-500/50'
                      : 'hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectRoute(route)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                  >
                    <span
                      className="w-3 h-1 rounded-xs shrink-0"
                      style={{ backgroundColor: route.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 truncate">
                        {getSidebarRouteLabel(route)}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-tabular">
                        {routeTowers.length} vị trí · {lengthLabel}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onZoomRoute(route)}
                    title={`Phóng to tuyến ${route.code}`}
                    className="p-1 rounded hover:bg-slate-700/80 text-sky-400 shrink-0 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleRouteVisibility(route.id)}
                    title={isVisible ? `Ẩn tuyến ${route.code}` : `Hiện tuyến ${route.code}`}
                    className="p-1 rounded hover:bg-slate-700/80 text-slate-300 shrink-0 cursor-pointer"
                  >
                    {isVisible ? (
                      <Eye className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      onContextRoute(route, rect.right + 4, rect.top);
                    }}
                    title="Mở menu chức năng đường dây"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700/80 opacity-70 group-hover:opacity-100 shrink-0 cursor-pointer"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
};
