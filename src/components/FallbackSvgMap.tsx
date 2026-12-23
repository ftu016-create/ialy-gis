import React, { useMemo, useRef, useState } from 'react';
import { Facility, LayerVisibility, PowerLineRoute, Tower } from '../types/gis';
import { buildOffsetLineCoords, computeBoundsForAll, getPositionedTowersForRoute } from '../utils/geo';

interface FallbackSvgMapProps {
  facilities: Facility[];
  routes: PowerLineRoute[];
  towers: Tower[];
  visibleFacilities: boolean;
  visibleRouteIds: Set<string>;
  layerVisibility: LayerVisibility;
  selectedFacilityId: string | null;
  selectedTowerId: string | null;
  selectedRouteId: string | null;
  isPickingCoord: boolean;
  is3DMode: boolean;
  onSelectFacility: (facility: Facility) => void;
  onSelectTower: (tower: Tower) => void;
  onContextTower: (tower: Tower, clientX: number, clientY: number) => void;
  onPickCoordinate: (lat: number, lon: number) => void;
  onCursorMove: (lat: number | null, lon: number | null) => void;
}

export const FallbackSvgMap: React.FC<FallbackSvgMapProps> = ({
  facilities,
  routes,
  towers,
  visibleFacilities,
  visibleRouteIds,
  layerVisibility,
  selectedFacilityId,
  selectedTowerId,
  selectedRouteId,
  isPickingCoord,
  is3DMode,
  onSelectFacility,
  onSelectTower,
  onContextTower,
  onPickCoordinate,
  onCursorMove,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const movedRef = useRef(false);

  const bounds = useMemo(() => computeBoundsForAll(facilities, towers), [facilities, towers]);

  const paddedBounds = useMemo(() => {
    const [[minLon, minLat], [maxLon, maxLat]] = bounds;
    const lonSpan = Math.max(0.005, maxLon - minLon);
    const latSpan = Math.max(0.005, maxLat - minLat);
    return {
      minLon: minLon - lonSpan * 0.18,
      maxLon: maxLon + lonSpan * 0.18,
      minLat: minLat - latSpan * 0.18,
      maxLat: maxLat + latSpan * 0.18,
    };
  }, [bounds]);

  const width = 1200;
  const height = 800;

  const project = (lon: number, lat: number): [number, number] => {
    const nx = (lon - paddedBounds.minLon) / (paddedBounds.maxLon - paddedBounds.minLon);
    const ny = 1 - (lat - paddedBounds.minLat) / (paddedBounds.maxLat - paddedBounds.minLat);
    return [nx * width, ny * height];
  };

  const unproject = (svgX: number, svgY: number): [number, number] => {
    const nx = svgX / width;
    const ny = svgY / height;
    const lon = paddedBounds.minLon + nx * (paddedBounds.maxLon - paddedBounds.minLon);
    const lat = paddedBounds.minLat + (1 - ny) * (paddedBounds.maxLat - paddedBounds.minLat);
    return [lat, lon];
  };

  const getSvgCoords = (clientX: number, clientY: number): [number, number] | null => {
    const el = svgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const rawX = ((clientX - rect.left) / rect.width) * width;
    const rawY = ((clientY - rect.top) / rect.height) * height;
    const worldX = (rawX - width / 2 - pan.x) / zoom + width / 2;
    const worldY = (rawY - height / 2 - pan.y) / zoom + height / 2;
    return [worldX, worldY];
  };

  const routeMap = useMemo(() => new Map(routes.map((r) => [r.id, r])), [routes]);

  const gridLines = useMemo(() => {
    const cols = 10;
    const rows = 8;
    const vLines = Array.from({ length: cols + 1 }, (_, i) => (i / cols) * width);
    const hLines = Array.from({ length: rows + 1 }, (_, i) => (i / rows) * height);
    return { vLines, hLines };
  }, []);

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#060D1A] ${
        isPickingCoord ? 'cursor-crosshair' : dragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      onWheel={(e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        setZoom((z) => Math.min(8, Math.max(0.5, z * factor)));
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        movedRef.current = false;
        setDragging({ startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
      }}
      onMouseMove={(e) => {
        const world = getSvgCoords(e.clientX, e.clientY);
        if (world) {
          const [lat, lon] = unproject(world[0], world[1]);
          onCursorMove(lat, lon);
        }
        if (dragging) {
          const dx = e.clientX - dragging.startX;
          const dy = e.clientY - dragging.startY;
          if (Math.hypot(dx, dy) > 4) movedRef.current = true;
          setPan({ x: dragging.origX + dx, y: dragging.origY + dy });
        }
      }}
      onMouseUp={(e) => {
        if (dragging && !movedRef.current && isPickingCoord && e.button === 0) {
          const world = getSvgCoords(e.clientX, e.clientY);
          if (world) {
            const [lat, lon] = unproject(world[0], world[1]);
            onPickCoordinate(lat, lon);
          }
        }
        setDragging(null);
      }}
      onMouseLeave={() => {
        setDragging(null);
        onCursorMove(null, null);
      }}
    >
      <div
        className="w-full h-full transition-transform duration-300"
        style={{
          transform: is3DMode ? 'perspective(1200px) rotateX(28deg) scale(1.04)' : 'none',
          transformOrigin: 'center center',
        }}
      >
        <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="w-full h-full">
          <defs>
            <radialGradient id="gis-bg-glow" cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#0E223F" />
              <stop offset="100%" stopColor="#050A14" />
            </radialGradient>
          </defs>
          <rect width={width} height={height} fill="url(#gis-bg-glow)" />

          <g transform={`translate(${width / 2 + pan.x}, ${height / 2 + pan.y}) scale(${zoom}) translate(${-width / 2}, ${-height / 2})`}>
            {/* Coordinate grid */}
            {gridLines.vLines.map((x, idx) => (
              <line key={`vg-${idx}`} x1={x} y1={0} x2={x} y2={height} stroke="rgba(56, 189, 248, 0.08)" strokeWidth={1 / zoom} />
            ))}
            {gridLines.hLines.map((y, idx) => (
              <line key={`hg-${idx}`} x1={0} y1={y} x2={width} y2={y} stroke="rgba(56, 189, 248, 0.08)" strokeWidth={1 / zoom} />
            ))}

            {/* Illustrative river corridor shape for Ialy context */}
            <path
              d="M 120 110 C 260 150, 340 240, 440 210 C 560 175, 680 120, 860 95"
              fill="none"
              stroke="rgba(14, 165, 233, 0.14)"
              strokeWidth={18 / zoom}
              strokeLinecap="round"
            />

            {/* Power lines (3 parallel conductors per route) */}
            {layerVisibility.powerLines &&
              routes
                .filter((r) => visibleRouteIds.has(r.id))
                .map((route) => {
                  const positioned = getPositionedTowersForRoute(towers, route.id);
                  if (positioned.length < 2) return null;
                  const baseCoords: [number, number][] = positioned.map((t) => [
                    t.longitude as number,
                    t.latitude as number,
                  ]);
                  const isHighlighted = selectedRouteId === route.id;
                  const offsets = [-5.5, 0, 5.5];
                  return (
                    <g key={route.id} opacity={selectedRouteId && !isHighlighted ? 0.4 : 1}>
                      {offsets.map((offset, idx) => {
                        const lineCoords = buildOffsetLineCoords(baseCoords, offset);
                        const pointsAttr = lineCoords
                          .map(([lon, lat]) => project(lon, lat).join(','))
                          .join(' ');
                        return (
                          <polyline
                            key={`${route.id}-phase-${idx}`}
                            points={pointsAttr}
                            fill="none"
                            stroke={route.colorHex}
                            strokeWidth={(idx === 1 ? (isHighlighted ? 3.5 : 2.3) : isHighlighted ? 2 : 1.25) / zoom}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            opacity={idx === 1 ? 0.95 : 0.7}
                          />
                        );
                      })}
                    </g>
                  );
                })}

            {/* Facilities */}
            {layerVisibility.facilities &&
              visibleFacilities &&
              facilities.map((fac) => {
                const [cx, cy] = project(fac.longitude, fac.latitude);
                const isSelected = selectedFacilityId === fac.id;
                const r = (isSelected ? 12 : 9) / zoom;
                return (
                  <g
                    key={fac.id}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectFacility(fac);
                    }}
                  >
                    <circle cx={cx} cy={cy} r={r * 1.8} fill={fac.colorHex} opacity={0.18} />
                    <rect
                      x={cx - r}
                      y={cy - r}
                      width={r * 2}
                      height={r * 2}
                      rx={3 / zoom}
                      fill={fac.colorHex}
                      stroke="#FFFFFF"
                      strokeWidth={2 / zoom}
                    />
                    <text
                      x={cx}
                      y={cy - r - 6 / zoom}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize={12 / zoom}
                      fontWeight={600}
                      style={{ paintOrder: 'stroke', stroke: '#050A14', strokeWidth: 3 / zoom }}
                    >
                      {fac.name}
                    </text>
                  </g>
                );
              })}

            {/* Towers (only positioned towers) */}
            {layerVisibility.towers &&
              towers
                .filter(
                  (t) =>
                    visibleRouteIds.has(t.routeId) &&
                    t.latitude !== null &&
                    t.longitude !== null,
                )
                .map((tower) => {
                  const [cx, cy] = project(tower.longitude as number, tower.latitude as number);
                  const route = routeMap.get(tower.routeId);
                  const color = route?.colorHex ?? '#38BDF8';
                  const isSelected = selectedTowerId === tower.id;
                  const r = (isSelected ? 7.5 : 5.5) / zoom;
                  return (
                    <g
                      key={tower.id}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTower(tower);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onContextTower(tower, e.clientX, e.clientY);
                      }}
                    >
                      {isSelected && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={r * 2}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth={2 / zoom}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r}
                        fill={color}
                        stroke="#070D17"
                        strokeWidth={1.8 / zoom}
                      />
                      {layerVisibility.towerLabels && (
                        <text
                          x={cx + r + 4 / zoom}
                          y={cy + 3.5 / zoom}
                          fill="#E2E8F0"
                          fontSize={11 / zoom}
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight={600}
                          style={{ paintOrder: 'stroke', stroke: '#050A14', strokeWidth: 3 / zoom }}
                        >
                          {tower.code}
                        </text>
                      )}
                    </g>
                  );
                })}
          </g>
        </svg>
      </div>

      {/* Fallback reset zoom button */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-[#0C1524]/90 border border-slate-700/80 rounded-md px-2.5 py-1.5 text-xs text-slate-300">
        <span>Chế độ nền vector cục bộ</span>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="ml-2 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
        >
          Đặt lại khung nhìn
        </button>
      </div>
    </div>
  );
};
