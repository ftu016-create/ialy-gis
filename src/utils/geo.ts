import { Facility, PowerLineRoute, Tower } from '../types/gis';

/**
 * Compute parallel offset polyline in [longitude, latitude] order
 * Used solely for illustrative 3-phase conductor visualization on the 2D/3D map.
 */
export function buildOffsetLineCoords(
  coords: [number, number][],
  offsetMeters: number,
): [number, number][] {
  if (coords.length < 2 || offsetMeters === 0) return coords;

  const avgLatRad = (coords.reduce((sum, c) => sum + c[1], 0) / coords.length) * (Math.PI / 180);
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos(avgLatRad);

  const result: [number, number][] = [];

  for (let i = 0; i < coords.length; i++) {
    const prev = coords[Math.max(0, i - 1)];
    const next = coords[Math.min(coords.length - 1, i + 1)];

    const dx = (next[0] - prev[0]) * metersPerDegLon;
    const dy = (next[1] - prev[1]) * metersPerDegLat;
    const len = Math.hypot(dx, dy) || 1;

    // Perpendicular unit vector (-dy/len, dx/len)
    const nx = -dy / len;
    const ny = dx / len;

    const lon = coords[i][0] + (nx * offsetMeters) / metersPerDegLon;
    const lat = coords[i][1] + (ny * offsetMeters) / metersPerDegLat;
    result.push([lon, lat]);
  }

  return result;
}

export function getPositionedTowersForRoute(towers: Tower[], routeId: string): Tower[] {
  return towers
    .filter((t) => t.routeId === routeId && t.latitude !== null && t.longitude !== null)
    .sort((a, b) => a.order - b.order);
}

export function computeBoundsForAll(
  facilities: Facility[],
  towers: Tower[],
): [[number, number], [number, number]] {
  const points: [number, number][] = [];

  facilities.forEach((f) => {
    if (Number.isFinite(f.longitude) && Number.isFinite(f.latitude)) {
      points.push([f.longitude, f.latitude]);
    }
  });

  towers.forEach((t) => {
    if (t.latitude !== null && t.longitude !== null && Number.isFinite(t.latitude) && Number.isFinite(t.longitude)) {
      points.push([t.longitude, t.latitude]);
    }
  });

  if (points.length === 0) {
    return [
      [107.79, 14.205],
      [107.812, 14.225],
    ];
  }

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  for (const [lon, lat] of points) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }

  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

export function computeBoundsForRoute(
  towers: Tower[],
  routeId: string,
): [[number, number], [number, number]] | null {
  const positioned = getPositionedTowersForRoute(towers, routeId);
  if (positioned.length === 0) return null;

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  for (const t of positioned) {
    const lon = t.longitude as number;
    const lat = t.latitude as number;
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }

  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeRouteLengthMeters(towers: Tower[], route: PowerLineRoute): number {
  const positioned = getPositionedTowersForRoute(towers, route.id);
  let total = 0;
  for (let i = 1; i < positioned.length; i++) {
    total += haversineDistanceMeters(
      positioned[i - 1].latitude as number,
      positioned[i - 1].longitude as number,
      positioned[i].latitude as number,
      positioned[i].longitude as number,
    );
  }
  return total;
}

export function buildFacilityFootprintPolygon(
  longitude: number,
  latitude: number,
  halfWidthMeters = 32,
  halfHeightMeters = 24,
): [number, number][][] {
  const latRad = (latitude * Math.PI) / 180;
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos(latRad);
  const dLon = halfWidthMeters / metersPerDegLon;
  const dLat = halfHeightMeters / metersPerDegLat;

  return [
    [
      [longitude - dLon, latitude - dLat],
      [longitude + dLon, latitude - dLat],
      [longitude + dLon, latitude + dLat],
      [longitude - dLon, latitude + dLat],
      [longitude - dLon, latitude - dLat],
    ],
  ];
}
