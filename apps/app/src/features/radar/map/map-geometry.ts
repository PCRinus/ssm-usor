import { type CountyCode, countyNames, type RadarSignalKind } from '@ssm-usor/contracts';

export interface MapPoint {
  cui: string;
  lat: number;
  lon: number;
  precision: 'exact' | 'locality';
  kind: RadarSignalKind;
}

export interface Office {
  lat: number;
  lon: number;
}

const earthKm = 6371.0088;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (radiansValue: number) => (radiansValue * 180) / Math.PI;

// The distance filter is straight-line distance on the sphere, as the API measures it, so the
// ring is drawn the same way rather than as a circle in screen pixels.
export function geodesicRing(centre: Office, km: number, steps = 128): [number, number][] {
  const distance = km / earthKm;
  const lat = radians(centre.lat);
  const lon = radians(centre.lon);
  return Array.from({ length: steps + 1 }, (_, index) => {
    const bearing = (2 * Math.PI * index) / steps;
    const lat2 = Math.asin(
      Math.sin(lat) * Math.cos(distance) + Math.cos(lat) * Math.sin(distance) * Math.cos(bearing)
    );
    const lon2 =
      lon +
      Math.atan2(
        Math.sin(bearing) * Math.sin(distance) * Math.cos(lat),
        Math.cos(distance) - Math.sin(lat) * Math.sin(lat2)
      );
    return [degrees(lon2), degrees(lat2)];
  });
}

export type Bounds = [[number, number], [number, number]];

export function boundsOf(coordinates: readonly (readonly [number, number])[]): Bounds | null {
  if (coordinates.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [lon, lat] of coordinates) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}

export function zoneBounds(points: readonly MapPoint[], office: Office | null, maxKm?: number) {
  const coordinates: [number, number][] = points.map((point) => [point.lon, point.lat]);
  if (office) coordinates.push([office.lon, office.lat]);
  if (office && maxKm) coordinates.push(...geodesicRing(office, maxKm, 16));
  return boundsOf(coordinates);
}

export function pointsCollection(points: readonly MapPoint[]) {
  return {
    type: 'FeatureCollection' as const,
    features: points.map((point) => ({
      type: 'Feature' as const,
      properties: { cui: point.cui, kind: point.kind, precision: point.precision },
      geometry: { type: 'Point' as const, coordinates: [point.lon, point.lat] },
    })),
  };
}

export function zoneLabel(countyCodes: readonly CountyCode[]) {
  const names = countyCodes.map((code) => countyNames[code]);
  if (names.length === 1) return `județul ${names[0]}`;
  return `județele ${names.slice(0, -1).join(', ')} și ${names.at(-1)}`;
}
