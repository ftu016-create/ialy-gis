import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Layers,
  LocateFixed,
  Maximize2,
  Minus,
  Plus,
  Satellite,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  Facility,
  LayerVisibility,
  PowerLineRoute,
  Tower,
} from '../types/gis';
import {
  buildOffsetLineCoords,
  computeBoundsForAll,
  computeBoundsForRoute,
  getPositionedTowersForRoute,
} from '../utils/geo';
import { STATIC_SATELLITE_MAP } from '../data/technicalData';

interface GisMapViewportProps {
  facilities: Facility[];
  routes: PowerLineRoute[];
  towers: Tower[];
  visibleFacilities: boolean;
  visibleRouteIds: Set<string>;
  layerVisibility: LayerVisibility;
  onChangeLayerVisibility: (next: LayerVisibility) => void;
  selectedFacilityId: string | null;
  selectedTowerId: string | null;
  selectedRouteId: string | null;
  flyToRequest: {
    type: 'all' | 'point' | 'route';
    lat?: number;
    lon?: number;
    zoom?: number;
    routeId?: string;
    nonce: number;
  } | null;
  isPickingCoord: boolean;
  pickingTargetCode: string | null;
  onCancelPickCoord: () => void;
  onPickCoordinate: (lat: number, lon: number) => void;
  onSelectFacility: (facility: Facility) => void;
  onSelectRoute?: (route: PowerLineRoute) => void;
  onContextRoute?: (route: PowerLineRoute, clientX: number, clientY: number) => void;
  onOpenRouteDetail?: (route: PowerLineRoute) => void;
  onSelectTower: (tower: Tower) => void;
  onContextTower: (tower: Tower, clientX: number, clientY: number) => void;
  onOpenTowerDetail: (tower: Tower) => void;
  onEditFacility: (facility: Facility) => void;
}

const IMG_W = STATIC_SATELLITE_MAP.width;
const IMG_H = STATIC_SATELLITE_MAP.height;
const { minLon, maxLon, minLat, maxLat } = STATIC_SATELLITE_MAP;

function projectToImage(lon: number, lat: number): [number, number] {
  const x = ((lon - minLon) / (maxLon - minLon)) * IMG_W;
  const y = (1 - (lat - minLat) / (maxLat - minLat)) * IMG_H;
  return [x, y];
}

function unprojectFromImage(x: number, y: number): [number, number] {
  const lon = minLon + (x / IMG_W) * (maxLon - minLon);
  const lat = minLat + (1 - y / IMG_H) * (maxLat - minLat);
  return [lat, lon];
}

function getMarkerShortLabel(tower: Tower): string {
  if (tower.code === 'Xà Pooc tích') {
    if (tower.id.endsWith('-CT')) return `XPT (${tower.routeId})`;
    if (tower.id.endsWith('-OPY')) return `XPT OPY (${tower.routeId})`;
    return 'Xà Pooc tích';
  }
  return tower.code;
}

export const GisMapViewport: React.FC<GisMapViewportProps> = ({
  facilities,
  routes,
  towers,
  visibleFacilities,
  visibleRouteIds,
  layerVisibility,
  onChangeLayerVisibility,
  selectedFacilityId,
  selectedTowerId,
  selectedRouteId,
  flyToRequest,
  isPickingCoord,
  pickingTargetCode,
  onCancelPickCoord,
  onPickCoordinate,
  onSelectFacility,
  onSelectRoute,
  onContextRoute,
  onOpenRouteDetail,
  onSelectTower,
  onContextTower,
  onOpenTowerDetail,
  onEditFacility,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  // View transform in container pixel space: screenX = imageX * scale + tx
  const [view, setView] = useState({ scale: 0.75, tx: 0, ty: 0 });
  const [animateTransition, setAnimateTransition] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
    moved: boolean;
  } | null>(null);

  const [baseMode, setBaseMode] = useState<'satellite' | 'grid'>('satellite');
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number | null; lon: number | null }>({
    lat: null,
    lon: null,
  });

  const [activePopup, setActivePopup] = useState<
    | { kind: 'tower'; towerId: string }
    | { kind: 'facility'; facilityId: string }
    | { kind: 'route'; routeId: string }
    | null
  >(null);

  const initializedRef = useRef(false);
  const userMovedRef = useRef(false);
  const lastSizeRef = useRef({ width: 0, height: 0 });
  const routeMap = useMemo(() => new Map(routes.map((r) => [r.id, r])), [routes]);

  // Observe container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitBoundsToView = useCallback(
    (
      bounds: [[number, number], [number, number]],
      padPx = 72,
      smooth = true,
      targetSize?: { width: number; height: number },
    ) => {
      const cw = targetSize?.width || containerSize.width || window.innerWidth || 1200;
      const ch = targetSize?.height || containerSize.height || window.innerHeight || 800;
      const [x1, y2] = projectToImage(bounds[0][0], bounds[0][1]);
      const [x2, y1] = projectToImage(bounds[1][0], bounds[1][1]);
      const bw = Math.max(80, Math.abs(x2 - x1));
      const bh = Math.max(80, Math.abs(y2 - y1));
      const effPadX = Math.min(padPx, Math.round(cw * 0.12));
      const effPadY = Math.min(padPx, Math.round(ch * 0.12));
      const availW = Math.max(160, cw - effPadX * 2);
      const availH = Math.max(160, ch - effPadY * 2);
      const fitScale = Math.min(availW / bw, availH / bh);
      const coverScale = Math.max(cw / IMG_W, ch / IMG_H);
      const maxFitScale = Math.min(
        Math.max(160, cw - 40) / bw,
        Math.max(160, ch - 40) / bh,
      );
      const desiredScale =
        coverScale <= maxFitScale ? Math.max(fitScale, coverScale) : fitScale;
      const scale = Math.min(3.5, Math.max(0.28, desiredScale));
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      let tx = cw / 2 - cx * scale;
      let ty = ch / 2 - cy * scale;
      const scaledW = IMG_W * scale;
      const scaledH = IMG_H * scale;
      if (scaledW >= cw) {
        tx = Math.min(0, Math.max(cw - scaledW, tx));
      }
      if (scaledH >= ch) {
        ty = Math.min(0, Math.max(ch - scaledH, ty));
      }
      setAnimateTransition(smooth);
      setView({
        scale,
        tx,
        ty,
      });
    },
    [containerSize.width, containerSize.height],
  );

  const fitAllBounds = useCallback(
    (smooth = true, targetSize?: { width: number; height: number }) => {
      userMovedRef.current = false;
      const bounds = computeBoundsForAll(facilities, towers);
      fitBoundsToView(bounds, 72, smooth, targetSize);
    },
    [facilities, towers, fitBoundsToView],
  );

  const zoomToPoint = useCallback(
    (lat: number, lon: number, targetScale = 1.9, smooth = true) => {
      userMovedRef.current = true;
      const cw = containerSize.width || window.innerWidth || 1200;
      const ch = containerSize.height || window.innerHeight || 800;
      const [px, py] = projectToImage(lon, lat);
      const scale = Math.min(4.5, Math.max(0.28, targetScale));
      setAnimateTransition(smooth);
      setView({
        scale,
        tx: cw / 2 - px * scale,
        ty: ch / 2 - py * scale,
      });
    },
    [containerSize.width, containerSize.height],
  );

  const zoomToRoute = useCallback(
    (routeId: string) => {
      userMovedRef.current = true;
      const b = computeBoundsForRoute(towers, routeId);
      if (b) fitBoundsToView(b, 84, true);
    },
    [towers, fitBoundsToView],
  );

  // Fit initial view once real container size is measured, and keep centered on resize
  useEffect(() => {
    if (containerSize.width <= 0 || containerSize.height <= 0) return;
    const prevSize = lastSizeRef.current;
    lastSizeRef.current = containerSize;

    if (!initializedRef.current) {
      initializedRef.current = true;
      fitAllBounds(false, containerSize);
      return;
    }

    if (prevSize.width === containerSize.width && prevSize.height === containerSize.height) {
      return;
    }

    if (!userMovedRef.current) {
      fitAllBounds(true, containerSize);
    } else if (prevSize.width > 0 && prevSize.height > 0) {
      // Preserve the exact map coordinate that was centered in the previous viewport
      setAnimateTransition(false);
      setView((prev) => {
        const centerImgX = (prevSize.width / 2 - prev.tx) / prev.scale;
        const centerImgY = (prevSize.height / 2 - prev.ty) / prev.scale;
        return {
          ...prev,
          tx: containerSize.width / 2 - centerImgX * prev.scale,
          ty: containerSize.height / 2 - centerImgY * prev.scale,
        };
      });
    }
  }, [containerSize, fitAllBounds]);

  // Handle FlyTo requests from sidebar/search/buttons
  useEffect(() => {
    if (!flyToRequest) return;
    if (flyToRequest.type === 'all') {
      fitAllBounds(true);
    } else if (
      flyToRequest.type === 'point' &&
      typeof flyToRequest.lat === 'number' &&
      typeof flyToRequest.lon === 'number'
    ) {
      const targetScale = flyToRequest.zoom && flyToRequest.zoom >= 18 ? 2.1 : 1.75;
      zoomToPoint(flyToRequest.lat, flyToRequest.lon, targetScale, true);
    } else if (flyToRequest.type === 'route' && flyToRequest.routeId) {
      zoomToRoute(flyToRequest.routeId);
    }
  }, [flyToRequest, fitAllBounds, zoomToPoint, zoomToRoute]);

  const zoomByFactor = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      userMovedRef.current = true;
      const el = containerRef.current;
      const rect = el?.getBoundingClientRect();
      const anchorX = clientX !== undefined && rect ? clientX - rect.left : containerSize.width / 2;
      const anchorY = clientY !== undefined && rect ? clientY - rect.top : containerSize.height / 2;

      setAnimateTransition(clientX === undefined);
      setView((prev) => {
        const nextScale = Math.min(4.8, Math.max(0.28, prev.scale * factor));
        const imgX = (anchorX - prev.tx) / prev.scale;
        const imgY = (anchorY - prev.ty) / prev.scale;
        return {
          scale: nextScale,
          tx: anchorX - imgX * nextScale,
          ty: anchorY - imgY * nextScale,
        };
      });
    },
    [containerSize.width, containerSize.height],
  );

  // Wheel listener (non-passive so we can preventDefault cleanly)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomByFactor(factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomByFactor]);

  const screenToLatLon = (clientX: number, clientY: number): [number, number] | null => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const imgX = (sx - view.tx) / view.scale;
    const imgY = (sy - view.ty) / view.scale;
    return unprojectFromImage(imgX, imgY);
  };

  // Convert image coords to current screen coords for crisp non-scaling markers & labels
  const imageToScreen = (imgX: number, imgY: number): [number, number] => [
    imgX * view.scale + view.tx,
    imgY * view.scale + view.ty,
  ];

  // Grid lines in image space
  const gridLines = useMemo(() => {
    const vLines: { x: number; label: string }[] = [];
    const hLines: { y: number; label: string }[] = [];
    for (let lon = 107.786; lon <= 107.818; lon += 0.004) {
      const [x] = projectToImage(lon, minLat);
      vLines.push({ x, label: `${lon.toFixed(3)}°E` });
    }
    for (let lat = 14.206; lat <= 14.226; lat += 0.004) {
      const [, y] = projectToImage(minLon, lat);
      hLines.push({ y, label: `${lat.toFixed(3)}°N` });
    }
    return { vLines, hLines };
  }, []);

  // Power lines polylines (3 parallel phase conductors per route)
  const routeLines = useMemo(() => {
    if (!layerVisibility.powerLines) return [];
    const list: {
      routeId: string;
      colorHex: string;
      isHighlighted: boolean;
      dimmed: boolean;
      phases: { points: string; isCenter: boolean }[];
    }[] = [];

    routes
      .filter((r) => visibleRouteIds.has(r.id))
      .forEach((route) => {
        const positioned = getPositionedTowersForRoute(towers, route.id);
        if (positioned.length < 2) return;
        const baseCoords: [number, number][] = positioned.map((t) => [
          t.longitude as number,
          t.latitude as number,
        ]);
        const isHighlighted = selectedRouteId === route.id;
        const dimmed = Boolean(selectedRouteId && !isHighlighted);
        const offsets = [-5.5, 0, 5.5];
        const phases = offsets.map((offset, idx) => {
          const coords = buildOffsetLineCoords(baseCoords, offset);
          const points = coords
            .map(([lon, lat]) => {
              const [px, py] = projectToImage(lon, lat);
              return `${px.toFixed(1)},${py.toFixed(1)}`;
            })
            .join(' ');
          return { points, isCenter: idx === 1 };
        });
        list.push({ routeId: route.id, colorHex: route.colorHex, isHighlighted, dimmed, phases });
      });

    return list;
  }, [layerVisibility.powerLines, routes, visibleRouteIds, towers, selectedRouteId]);

  const positionedTowers = useMemo(
    () =>
      towers.filter(
        (t) =>
          visibleRouteIds.has(t.routeId) &&
          t.latitude !== null &&
          t.longitude !== null &&
          Number.isFinite(t.latitude) &&
          Number.isFinite(t.longitude),
      ),
    [towers, visibleRouteIds],
  );

  const activeTowerPopup = useMemo(() => {
    if (activePopup?.kind !== 'tower') return null;
    return towers.find((t) => t.id === activePopup.towerId) ?? null;
  }, [activePopup, towers]);

  const activeFacilityPopup = useMemo(() => {
    if (activePopup?.kind !== 'facility') return null;
    return facilities.find((f) => f.id === activePopup.facilityId) ?? null;
  }, [activePopup, facilities]);

  const activeRoutePopup = useMemo(() => {
    if (activePopup?.kind !== 'route') return null;
    return routes.find((r) => r.id === activePopup.routeId) ?? null;
  }, [activePopup, routes]);

  // Scale bar calculation (approx meters per image pixel)
  const metersPerImagePx = useMemo(() => {
    const avgLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
    const totalMetersX = (maxLon - minLon) * 111320 * Math.cos(avgLatRad);
    return totalMetersX / IMG_W;
  }, []);

  const scaleBar = useMemo(() => {
    const metersPerScreenPx = metersPerImagePx / view.scale;
    const candidates = [50, 100, 200, 250, 500, 1000];
    const targetMeters = metersPerScreenPx * 110;
    const chosen =
      candidates.reduce((prev, curr) =>
        Math.abs(curr - targetMeters) < Math.abs(prev - targetMeters) ? curr : prev,
      ) ?? 200;
    return {
      widthPx: Math.max(40, Math.min(180, Math.round(chosen / metersPerScreenPx))),
      label: chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`,
    };
  }, [metersPerImagePx, view.scale]);

  // Determine whether zoomed out enough to hide non-essential XPT labels
  const showAllLabels = view.scale >= 0.88;

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full bg-[#070D17] overflow-hidden select-none ${
        isPickingCoord ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        dragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          origTx: view.tx,
          origTy: view.ty,
          moved: false,
        };
        setAnimateTransition(false);
        setIsDragging(true);
      }}
      onMouseMove={(e) => {
        const coords = screenToLatLon(e.clientX, e.clientY);
        if (coords) setCursorCoords({ lat: coords[0], lon: coords[1] });
        const drag = dragRef.current;
        if (drag) {
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          if (Math.hypot(dx, dy) > 4) {
            drag.moved = true;
            userMovedRef.current = true;
          }
          const nextTx = drag.origTx + dx;
          const nextTy = drag.origTy + dy;
          setView((prev) => ({
            ...prev,
            tx: nextTx,
            ty: nextTy,
          }));
        }
      }}
      onMouseUp={(e) => {
        if (dragRef.current && !dragRef.current.moved && e.button === 0) {
          if (isPickingCoord) {
            const coords = screenToLatLon(e.clientX, e.clientY);
            if (coords) onPickCoordinate(coords[0], coords[1]);
          } else {
            setActivePopup(null);
          }
        }
        dragRef.current = null;
        setIsDragging(false);
      }}
      onMouseLeave={() => {
        dragRef.current = null;
        setIsDragging(false);
        setCursorCoords({ lat: null, lon: null });
      }}
      onDoubleClick={(e) => {
        if (isPickingCoord) return;
        zoomByFactor(1.45, e.clientX, e.clientY);
      }}
    >
      {/* Transformed Static Satellite Map + SVG Power Lines */}
      <div
        className="absolute top-0 left-0 origin-top-left pointer-events-none"
        style={{
          width: IMG_W,
          height: IMG_H,
          transform: `translate3d(${view.tx}px, ${view.ty}px, 0) scale(${view.scale})`,
          transition: animateTransition ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
          willChange: 'transform',
        }}
      >
        {baseMode === 'satellite' ? (
          <img
            src={STATIC_SATELLITE_MAP.imageUrl}
            alt="Bản đồ vệ tinh tĩnh khu vực Thủy điện Ialy"
            draggable={false}
            width={IMG_W}
            height={IMG_H}
            className="block w-full h-full object-fill brightness-[0.94] contrast-[1.06]"
          />
        ) : (
          <div className="w-full h-full bg-[#071120] relative">
            <svg width={IMG_W} height={IMG_H} className="block w-full h-full">
              {gridLines.vLines.map((l) => (
                <g key={l.label}>
                  <line
                    x1={l.x}
                    y1={0}
                    x2={l.x}
                    y2={IMG_H}
                    stroke="rgba(56, 189, 248, 0.16)"
                    strokeWidth={1.5 / view.scale}
                  />
                  <text
                    x={l.x + 8 / view.scale}
                    y={24 / view.scale}
                    fill="rgba(148, 163, 184, 0.7)"
                    fontSize={12 / view.scale}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {l.label}
                  </text>
                </g>
              ))}
              {gridLines.hLines.map((l) => (
                <g key={l.label}>
                  <line
                    x1={0}
                    y1={l.y}
                    x2={IMG_W}
                    y2={l.y}
                    stroke="rgba(56, 189, 248, 0.16)"
                    strokeWidth={1.5 / view.scale}
                  />
                  <text
                    x={10 / view.scale}
                    y={l.y - 6 / view.scale}
                    fill="rgba(148, 163, 184, 0.7)"
                    fontSize={12 / view.scale}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {l.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}

        {/* Crisp 3-Phase Power Line SVG Overlay */}
        <svg
          width={IMG_W}
          height={IMG_H}
          viewBox={`0 0 ${IMG_W} ${IMG_H}`}
          className="absolute inset-0 pointer-events-none"
        >
          {routeLines.map((rl) => {
            const routeObj = routeMap.get(rl.routeId);
            const centerPhase = rl.phases.find((p) => p.isCenter);
            return (
              <g key={rl.routeId} opacity={rl.dimmed ? 0.35 : 0.96}>
                {rl.phases.map((p, idx) => {
                  const lineW =
                    (p.isCenter ? (rl.isHighlighted ? 4.4 : 2.8) : rl.isHighlighted ? 2.4 : 1.5) /
                    view.scale;
                  return (
                    <g key={`${rl.routeId}-${idx}`}>
                      <polyline
                        points={p.points}
                        fill="none"
                        stroke="#020617"
                        strokeWidth={lineW + 2.2 / view.scale}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.75}
                      />
                      <polyline
                        points={p.points}
                        fill="none"
                        stroke={rl.colorHex}
                        strokeWidth={lineW}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={p.isCenter ? 1 : 0.85}
                      />
                    </g>
                  );
                })}
                {routeObj && centerPhase && (
                  <polyline
                    points={centerPhase.points}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16 / view.scale}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                      pointerEvents: isPickingCoord ? 'none' : 'stroke',
                      cursor: isPickingCoord ? 'crosshair' : 'pointer',
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isPickingCoord) return;
                      setActivePopup({ kind: 'route', routeId: routeObj.id });
                      onSelectRoute?.(routeObj);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setActivePopup(null);
                      onContextRoute?.(routeObj, e.clientX, e.clientY);
                    }}
                  >
                    <title>{`${routeObj.name}${routeObj.technicalSpecs.totalLengthKm ? ` (${routeObj.technicalSpecs.totalLengthKm})` : ''}`}</title>
                  </polyline>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Screen-space Crisp Interactive Markers (always sharp at any zoom) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {/* Tower Markers */}
        {layerVisibility.towers &&
          positionedTowers.map((tower) => {
            const [imgX, imgY] = projectToImage(
              tower.longitude as number,
              tower.latitude as number,
            );
            const [sx, sy] = imageToScreen(imgX, imgY);
            if (sx < -80 || sx > containerSize.width + 80 || sy < -60 || sy > containerSize.height + 60) {
              return null;
            }
            const route = routeMap.get(tower.routeId);
            const color = route?.colorHex ?? '#38BDF8';
            const isSelected = selectedTowerId === tower.id;
            const isEndpoint = tower.code === 'Xà Pooc tích';
            const showLabel = isSelected || (layerVisibility.towerLabels && (showAllLabels || !isEndpoint));
            const label = getMarkerShortLabel(tower);

            return (
              <div
                key={tower.id}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  transform: `translate3d(${sx}px, ${sy}px, 0)`,
                  zIndex: isSelected ? 32 : 16,
                  transition: animateTransition ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
                }}
                className="pointer-events-auto"
              >
                <div
                  className="group relative flex items-center cursor-pointer"
                  style={{ transform: 'translate(-13px, -50%)' }}
                  title={`${tower.name} · ${route?.code ?? tower.routeId}\nVĩ độ: ${tower.latitude}\nKinh độ: ${tower.longitude}\nLoại trụ: ${tower.technicalSpecs.towerType || '—'}`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isPickingCoord) return;
                    setActivePopup({ kind: 'tower', towerId: tower.id });
                    onSelectTower(tower);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setActivePopup(null);
                    onContextTower(tower, e.clientX, e.clientY);
                  }}
                >
                  <div
                    className={`flex items-center justify-center w-[26px] h-[26px] rounded-full transition-transform ${
                      isSelected ? 'scale-125' : 'group-hover:scale-115'
                    }`}
                    style={{
                      backgroundColor: isSelected ? '#0EA5E9' : color,
                      border: `2px solid ${isSelected ? '#FFFFFF' : '#070D17'}`,
                      boxShadow: isSelected
                        ? '0 0 0 4px rgba(255,255,255,0.35), 0 0 14px rgba(56,189,248,0.9)'
                        : '0 2px 6px rgba(0,0,0,0.72)',
                    }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 2L8 22M12 2l4 20M6 9h12M7 15h10" />
                    </svg>
                  </div>
                  {showLabel && (
                    <span
                      className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold whitespace-nowrap border shadow-md"
                      style={{
                        background: isSelected ? '#0EA5E9' : 'rgba(7, 13, 23, 0.9)',
                        color: isSelected ? '#FFFFFF' : '#F1F5F9',
                        borderColor: isSelected ? '#FFFFFF' : color,
                      }}
                    >
                      {label}
                    </span>
                  )}
                </div>
              </div>
            );
          })}

        {/* Facility Markers */}
        {layerVisibility.facilities &&
          visibleFacilities &&
          facilities.map((fac) => {
            if (!Number.isFinite(fac.longitude) || !Number.isFinite(fac.latitude)) return null;
            const [imgX, imgY] = projectToImage(fac.longitude, fac.latitude);
            const [sx, sy] = imageToScreen(imgX, imgY);
            if (sx < -180 || sx > containerSize.width + 180 || sy < -80 || sy > containerSize.height + 80) {
              return null;
            }
            const isSelected = selectedFacilityId === fac.id;

            return (
              <div
                key={fac.id}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  transform: `translate3d(${sx}px, ${sy}px, 0)`,
                  zIndex: isSelected ? 36 : 24,
                  transition: animateTransition ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
                }}
                className="pointer-events-auto"
              >
                <div
                  className="group flex flex-col items-center cursor-pointer"
                  style={{ transform: 'translate(-50%, -100%)' }}
                  title={`${fac.name} (${fac.code}) — ${fac.latitude}, ${fac.longitude}`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isPickingCoord) return;
                    setActivePopup({ kind: 'facility', facilityId: fac.id });
                    onSelectFacility(fac);
                  }}
                >
                  <div
                    className="px-2 py-0.5 mb-1 rounded text-[11px] font-semibold tracking-tight text-white shadow-lg whitespace-nowrap border"
                    style={{
                      background: 'rgba(7, 13, 23, 0.92)',
                      borderColor: fac.colorHex,
                    }}
                  >
                    {fac.name}
                  </div>
                  <div
                    className={`flex items-center justify-center w-8 h-8 rounded-lg shadow-xl transition-transform ${
                      isSelected ? 'scale-110 ring-2 ring-white' : 'group-hover:scale-110'
                    }`}
                    style={{
                      backgroundColor: fac.colorHex,
                      border: '2px solid #FFFFFF',
                    }}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                    </svg>
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {/* Coordinate Picking Banner */}
      {isPickingCoord && (
        <div
          className="absolute top-14 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-lg bg-amber-950/95 border border-amber-500/70 text-amber-100 text-xs shadow-xl backdrop-blur-md"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Nhấn chuột trái lên bản đồ để chọn tọa độ mới cho{' '}
            <strong className="font-mono-tabular text-white">{pickingTargetCode}</strong>
          </span>
          <button
            type="button"
            onClick={onCancelPickCoord}
            className="ml-2 px-2.5 py-1 rounded bg-amber-800/80 hover:bg-amber-700 text-white font-medium cursor-pointer"
          >
            Hủy
          </button>
        </div>
      )}

      {/* Top-Left Map Toolbar (same form as before) */}
      <div
        className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center p-1 rounded-lg bg-[#0C1524]/92 border border-slate-700/80 backdrop-blur-md shadow-lg">
          <button
            type="button"
            onClick={() => setBaseMode('satellite')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              baseMode === 'satellite'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            Vệ tinh tĩnh
          </button>
          <button
            type="button"
            onClick={() => setBaseMode('grid')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              baseMode === 'grid'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Nền lưới tọa độ
          </button>
        </div>

        {/* Layer Visibility Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0C1524]/92 border border-slate-700/80 backdrop-blur-md text-xs font-medium text-slate-200 hover:text-white hover:border-slate-500 shadow-lg whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            Lớp dữ liệu
          </button>

          {showLayerMenu && (
            <div className="absolute left-0 mt-1.5 w-60 rounded-lg bg-[#0C1524]/98 border border-slate-700 shadow-2xl p-2 z-30 space-y-1">
              {(
                [
                  { key: 'facilities', label: `Công trình (${facilities.length})` },
                  { key: 'towers', label: `Marker trụ điện (${positionedTowers.length})` },
                  { key: 'powerLines', label: 'Tuyến đường dây 500 kV' },
                  { key: 'towerLabels', label: 'Nhãn mã trụ' },
                ] as { key: keyof LayerVisibility; label: string }[]
              ).map((item) => {
                const enabled = layerVisibility[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      onChangeLayerVisibility({
                        ...layerVisibility,
                        [item.key]: !enabled,
                      })
                    }
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer"
                  >
                    <span>{item.label}</span>
                    {enabled ? (
                      <Eye className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Route Zoom Buttons */}
        <div className="hidden xl:flex items-center p-1 rounded-lg bg-[#0C1524]/92 border border-slate-700/80 backdrop-blur-md shadow-lg gap-0.5">
          <span className="px-2 text-[11px] text-slate-400">Zoom tuyến:</span>
          {routes.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => zoomToRoute(r.id)}
              title={`Phóng to đến ${r.name}`}
              className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: r.colorHex }}
              />
              {r.code}
            </button>
          ))}
        </div>
      </div>

      {/* Top-Right Map Navigation & Zoom Controls */}
      <div
        className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => fitAllBounds(true)}
          title="Định vị lại toàn bộ công trình và các tuyến đường dây 500 kV"
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0C1524]/95 border border-slate-600/90 hover:border-sky-400 text-xs font-medium text-slate-100 shadow-xl backdrop-blur-md whitespace-nowrap cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5 text-sky-400" />
          Toàn bộ khu vực
        </button>

        <div className="flex flex-col rounded-lg bg-[#0C1524]/95 border border-slate-600/90 backdrop-blur-md shadow-xl overflow-hidden">
          <button
            type="button"
            onClick={() => zoomByFactor(1.3)}
            title="Phóng to (+)"
            aria-label="Phóng to"
            className="w-10 h-10 text-slate-100 hover:bg-blue-600/30 hover:text-white border-b border-slate-700/80 cursor-pointer flex items-center justify-center"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomByFactor(1 / 1.3)}
            title="Thu nhỏ (−)"
            aria-label="Thu nhỏ"
            className="w-10 h-10 text-slate-100 hover:bg-blue-600/30 hover:text-white border-b border-slate-700/80 cursor-pointer flex items-center justify-center"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => fitAllBounds(true)}
            title="Hướng Bắc – Khung nhìn chuẩn"
            aria-label="Đặt lại hướng Bắc"
            className="w-10 h-10 text-slate-100 hover:bg-blue-600/30 hover:text-white cursor-pointer flex items-center justify-center"
          >
            <Compass className="w-4 h-4 text-sky-400" />
          </button>
        </div>
      </div>

      {/* Bottom-Left Metric Scale Bar */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-15 flex flex-col items-start gap-1">
        <div
          className="px-2 py-0.5 bg-[#070D17]/85 border-x-2 border-b-2 border-slate-200 text-[10px] font-mono-tabular text-slate-100"
          style={{ width: scaleBar.widthPx }}
        >
          {scaleBar.label}
        </div>
      </div>

      {/* Left-Click Quick Popup Card for Tower */}
      {activeTowerPopup && (
        <div
          className="absolute bottom-14 left-3 z-25 w-84 rounded-xl bg-[#0C1524]/96 border border-slate-700/90 shadow-2xl backdrop-blur-md p-3.5"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-slate-400">
                {routeMap.get(activeTowerPopup.routeId)?.name ?? activeTowerPopup.routeId}
              </div>
              <h3 className="text-base font-semibold text-white mt-0.5">
                {activeTowerPopup.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActivePopup(null)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Đóng popup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2.5 space-y-1.5 text-xs border-t border-slate-800 pt-2.5">
            {activeTowerPopup.technicalSpecs.towerType && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-400 shrink-0">Kiểu trụ:</span>
                <span className="text-slate-200 text-right">
                  {activeTowerPopup.technicalSpecs.towerType}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 shrink-0">Vĩ độ / Kinh độ:</span>
              <span className="font-mono-tabular text-slate-200 text-right">
                {activeTowerPopup.latitude !== null && activeTowerPopup.longitude !== null
                  ? `${activeTowerPopup.latitude.toFixed(7)}, ${activeTowerPopup.longitude.toFixed(7)}`
                  : 'Chưa cập nhật tọa độ'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 shrink-0">Trạng thái:</span>
              <span className="text-sky-300 font-medium">{activeTowerPopup.status}</span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenTowerDetail(activeTowerPopup);
                setActivePopup(null);
              }}
              className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Xem hồ sơ chi tiết
            </button>
            {activeTowerPopup.latitude !== null && activeTowerPopup.longitude !== null && (
              <button
                type="button"
                onClick={() =>
                  zoomToPoint(
                    activeTowerPopup.latitude as number,
                    activeTowerPopup.longitude as number,
                    2.6,
                    true,
                  )
                }
                title="Phóng to sát vị trí trụ"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs flex items-center gap-1 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                Zoom trụ
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onContextTower(activeTowerPopup, rect.left, rect.top - 220);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
            >
              Menu
            </button>
          </div>
        </div>
      )}

      {/* Left-Click Quick Popup Card for Facility */}
      {activeFacilityPopup && (
        <div
          className="absolute bottom-14 left-3 z-25 w-88 rounded-xl bg-[#0C1524]/96 border border-slate-700/90 shadow-2xl backdrop-blur-md p-3.5"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-slate-400 font-mono-tabular">
                Mã công trình: {activeFacilityPopup.code}
              </div>
              <h3 className="text-base font-semibold text-white mt-0.5">
                {activeFacilityPopup.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActivePopup(null)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Đóng popup công trình"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2 text-xs text-slate-300 leading-relaxed">
            {activeFacilityPopup.description}
          </div>

          <div className="mt-2.5 space-y-1 text-xs border-t border-slate-800 pt-2">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Vĩ độ / Kinh độ:</span>
              <span className="font-mono-tabular text-slate-200">
                {activeFacilityPopup.latitude}, {activeFacilityPopup.longitude}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Đơn vị quản lý:</span>
              <span className="text-slate-200">{activeFacilityPopup.managementUnit}</span>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                zoomToPoint(activeFacilityPopup.latitude, activeFacilityPopup.longitude, 2.2, true)
              }
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs flex items-center gap-1 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              Phóng to
            </button>
            <button
              type="button"
              onClick={() => {
                onEditFacility(activeFacilityPopup);
                setActivePopup(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
            >
              Cập nhật công trình
            </button>
          </div>
        </div>
      )}

      {/* Left-Click Quick Popup Card for Power Line Route */}
      {activeRoutePopup && (
        <div
          className="absolute bottom-14 left-3 z-25 w-88 rounded-xl bg-[#0C1524]/96 border border-slate-700/90 shadow-2xl backdrop-blur-md p-3.5"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span
                  className="inline-block w-3 h-1 rounded-xs shrink-0"
                  style={{ backgroundColor: activeRoutePopup.colorHex }}
                />
                <span>Tuyến đường dây · {activeRoutePopup.code}</span>
              </div>
              <h3 className="text-base font-semibold text-white mt-0.5 leading-snug">
                {activeRoutePopup.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActivePopup(null)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Đóng popup tuyến đường dây"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2.5 space-y-1.5 text-xs border-t border-slate-800 pt-2.5">
            {(activeRoutePopup.technicalSpecs.startPoint ||
              activeRoutePopup.technicalSpecs.endPoint) && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-400 shrink-0">Điểm đầu → cuối:</span>
                <span className="text-slate-200 text-right">
                  {activeRoutePopup.technicalSpecs.startPoint || '—'} →{' '}
                  {activeRoutePopup.technicalSpecs.endPoint || '—'}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 shrink-0">Chiều dài / Vị trí:</span>
              <span className="font-mono-tabular text-slate-200 text-right">
                {activeRoutePopup.technicalSpecs.totalLengthKm ||
                  (activeRoutePopup.officialLengthKm !== undefined
                    ? `${activeRoutePopup.officialLengthKm.toString().replace('.', ',')} km`
                    : '—')}{' '}
                · {towers.filter((t) => t.routeId === activeRoutePopup.id).length} vị trí
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 shrink-0">Dây dẫn / Cấp ĐA:</span>
              <span className="text-slate-200 text-right truncate">
                {activeRoutePopup.technicalSpecs.conductorType || '—'} ·{' '}
                {activeRoutePopup.operationalSpecs.voltage || '500 kV'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400 shrink-0">Trạng thái:</span>
              <span className="text-sky-300 font-medium">{activeRoutePopup.status}</span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenRouteDetail?.(activeRoutePopup);
                setActivePopup(null);
              }}
              className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Xem hồ sơ chi tiết
            </button>
            <button
              type="button"
              onClick={() => zoomToRoute(activeRoutePopup.id)}
              title="Phóng to toàn tuyến"
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs flex items-center gap-1 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              Zoom tuyến
            </button>
            {onContextRoute && (
              <button
                type="button"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onContextRoute(activeRoutePopup, rect.left, rect.top - 220);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
              >
                Menu
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom HUD: Cursor Coordinates + Satellite Scale + Route Legend */}
      <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-15 flex items-center gap-3.5 px-3.5 py-1.5 rounded-lg bg-[#070D17]/90 border border-slate-800/90 backdrop-blur-md text-[11px] text-slate-300 shadow-lg">
        <div className="flex items-center gap-1.5 font-mono-tabular whitespace-nowrap">
          <span className="text-slate-400">Con trỏ:</span>
          <span>
            {cursorCoords.lat !== null && cursorCoords.lon !== null
              ? `${cursorCoords.lat.toFixed(7)}, ${cursorCoords.lon.toFixed(7)}`
              : '14.2150000, 107.8010000'}
          </span>
        </div>
        <span className="text-slate-700" aria-hidden="true">|</span>
        <div className="hidden md:flex items-center gap-2 font-mono-tabular whitespace-nowrap text-slate-400">
          <span>{baseMode === 'satellite' ? 'Ảnh vệ tinh tĩnh' : 'Lưới tọa độ'}</span>
          <span>·</span>
          <span>Tỷ lệ {Math.round(view.scale * 100)}%</span>
        </div>
        <span className="hidden lg:inline text-slate-700" aria-hidden="true">|</span>
        <div className="hidden lg:flex items-center gap-3 whitespace-nowrap">
          {routes.slice(0, 3).map((r) => (
            <span key={r.id} className="flex items-center gap-1.5">
              <span
                className="inline-block w-3 h-1 rounded-xs"
                style={{ backgroundColor: r.colorHex }}
              />
              <span>{r.code}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Attribution */}
      <div className="pointer-events-none absolute bottom-2.5 right-3 z-15 hidden sm:block px-2 py-0.5 rounded bg-[#070D17]/75 text-[10px] text-slate-400">
        Ảnh vệ tinh © Esri World Imagery
      </div>
    </div>
  );
};
