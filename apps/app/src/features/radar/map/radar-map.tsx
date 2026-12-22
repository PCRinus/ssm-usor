import 'maplibre-gl/dist/maplibre-gl.css';

import {
  type GeoJSONSource,
  type LngLatLike,
  Map as MapLibreMap,
  type MapLayerMouseEvent,
  ScaleControl,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import baseStyle from './basemap-style.json';
import {
  geodesicRing,
  type MapPoint,
  type Office,
  pointsCollection,
  zoneBounds,
} from './map-geometry';
import { markerImages } from './map-markers';

setWorkerUrl(workerUrl);

export interface RadarMapCamera {
  center: [number, number];
  zoom: number;
}

export interface RadarMapControls {
  zoomIn: () => void;
  zoomOut: () => void;
  showZone: () => void;
}

export interface RadarMapProps {
  points: readonly MapPoint[];
  office: Office | null;
  maxKm: number | undefined;
  selectedCui: string | null;
  // Changes when the user picks a row, so the map shows its pin; a pick on the map does not move it.
  reveal: { cui: string } | null;
  onSelect: (cui: string) => void;
  onChoose: (cuis: string[]) => void;
  onFailed: () => void;
  onZoom: (zoom: { canZoomIn: boolean; canZoomOut: boolean }) => void;
  controls: RefObject<RadarMapControls | null>;
  camera: RefObject<RadarMapCamera | null>;
  clusterRadius: number;
  label: string;
}

const maxZoom = 16;
const officeOffset = 10;
const officeSize = 24;
const labelSize = 12;
// In ems of the label, from the office's point: past the right edge of its shifted mark, level
// with its middle.
const officeLabelOffset = [
  (officeOffset + officeSize + 4) / labelSize,
  -(officeOffset + officeSize / 2) / labelSize,
] as const;
const minZoom = 5;
const romania: RadarMapCamera = { center: [24.97, 45.94], zoom: 5.6 };

const ease = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? { duration: 0 } : {};

function ringData(office: Office | null, maxKm: number | undefined) {
  return {
    type: 'FeatureCollection' as const,
    features:
      office && maxKm
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: { type: 'LineString' as const, coordinates: geodesicRing(office, maxKm) },
            },
          ]
        : [],
  };
}

function selectedData(points: readonly MapPoint[], cui: string | null) {
  const point = cui ? points.find((each) => each.cui === cui) : undefined;
  return pointsCollection(point ? [point] : []);
}

function loadImage(svg: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

const source = (map: MapLibreMap, id: string) => map.getSource<GeoJSONSource>(id);

export default function RadarMap(props: RadarMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [ready, setReady] = useState(false);
  const movedByUser = useRef(false);

  useEffect(() => {
    if (!container.current) return;
    let map: MapLibreMap;
    let loaded = false;
    const initial = latest.current;
    const camera =
      initial.camera.current ??
      (initial.office
        ? { center: [initial.office.lon, initial.office.lat] as [number, number], zoom: 8 }
        : romania);
    try {
      map = new MapLibreMap({
        container: container.current,
        style: baseStyle as StyleSpecification,
        center: camera.center as LngLatLike,
        zoom: camera.zoom,
        minZoom,
        maxZoom,
        attributionControl: false,
        cooperativeGestures: true,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText':
            'Ține apăsat Ctrl și rotește rotița ca să mărești harta',
          'CooperativeGesturesHandler.MacHelpText':
            'Ține apăsat ⌘ și rotește rotița ca să mărești harta',
          'CooperativeGesturesHandler.MobileHelpText': 'Mută harta cu două degete',
        },
      });
    } catch {
      initial.onFailed();
      return;
    }
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.getCanvas().setAttribute('aria-label', initial.label);
    map.addControl(new ScaleControl({ unit: 'metric', maxWidth: 90 }), 'bottom-left');

    // A tile that fails later leaves a gap; only a map that never drew is a failed map.
    map.on('error', () => {
      if (!loaded) latest.current.onFailed();
    });
    const reportZoom = () =>
      latest.current.onZoom({
        canZoomIn: map.getZoom() < maxZoom - 0.01,
        canZoomOut: map.getZoom() > minZoom + 0.01,
      });
    map.on('movestart', (event) => {
      if ('originalEvent' in event && event.originalEvent) movedByUser.current = true;
    });
    map.on('moveend', () => {
      const center = map.getCenter();
      latest.current.camera.current = { center: [center.lng, center.lat], zoom: map.getZoom() };
      reportZoom();
    });

    map.on('load', async () => {
      loaded = true;
      try {
        const images = await Promise.all(
          markerImages().map(async (marker) => ({ ...marker, image: await loadImage(marker.svg) }))
        );
        if (mapRef.current !== map) return;
        for (const marker of images) map.addImage(marker.id, marker.image);
      } catch {
        if (mapRef.current === map) latest.current.onFailed();
        return;
      }
      const current = latest.current;
      map.addSource('orgs', {
        type: 'geojson',
        data: pointsCollection(current.points),
        cluster: true,
        clusterRadius: current.clusterRadius,
        clusterMaxZoom: maxZoom,
      });
      map.addSource('selected', {
        type: 'geojson',
        data: selectedData(current.points, current.selectedCui),
      });
      map.addSource('office', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: current.office
            ? [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'Point',
                    coordinates: [current.office.lon, current.office.lat],
                  },
                },
              ]
            : [],
        },
      });
      void source(map, 'ring')?.setData(ringData(current.office, current.maxKm));
      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'orgs',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#ffffff',
          'circle-stroke-color': '#18342e',
          'circle-stroke-width': 1.5,
          'circle-radius': ['step', ['get', 'point_count'], 16, 10, 18, 100, 20],
        },
      });
      map.addLayer({
        id: 'pins',
        type: 'symbol',
        source: 'orgs',
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': [
            'case',
            ['==', ['get', 'precision'], 'locality'],
            ['concat', 'pin-', ['get', 'kind'], '-apx'],
            ['concat', 'pin-', ['get', 'kind']],
          ],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
        },
      });
      // The default office is the locality's centre, where that town's approximate pins and its
      // cluster sit: drawn above them and off to the corner, it stays visible, and a count drawn
      // above it stays readable when a cluster sits beside it.
      map.addLayer({
        id: 'office',
        type: 'symbol',
        source: 'office',
        layout: {
          'icon-image': 'office',
          'icon-anchor': 'bottom-left',
          'icon-offset': [officeOffset, -officeOffset],
          'icon-allow-overlap': true,
          'text-field': 'Biroul tău',
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-optional': true,
          'text-anchor': 'left',
          'text-offset': [officeLabelOffset[0], officeLabelOffset[1]],
        },
        paint: { 'text-color': '#18342e', 'text-halo-color': '#f8f7f1', 'text-halo-width': 1.5 },
      });
      map.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'orgs',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#18342e' },
      });
      map.addLayer({
        id: 'selected',
        type: 'symbol',
        source: 'selected',
        layout: {
          'icon-image': ['concat', 'selected-', ['get', 'kind']],
          'icon-anchor': 'bottom',
          'icon-offset': [0, 6],
          'icon-allow-overlap': true,
        },
      });

      for (const layer of ['pins', 'clusters', 'selected']) {
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
      }
      map.on('click', 'pins', (event: MapLayerMouseEvent) => {
        const cui = event.features?.[0]?.properties?.cui;
        if (typeof cui === 'string') latest.current.onSelect(cui);
      });
      map.on('click', 'clusters', async (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const clusterId = feature?.properties?.cluster_id;
        if (typeof clusterId !== 'number' || feature?.geometry.type !== 'Point') return;
        const orgs = source(map, 'orgs');
        if (!orgs) return;
        const zoom = await orgs.getClusterExpansionZoom(clusterId);
        // Organisations at the same point never come apart, so they are offered by name.
        if (zoom > maxZoom || map.getZoom() >= maxZoom) {
          const count = Number(feature.properties?.point_count ?? 0);
          const leaves = await orgs.getClusterLeaves(clusterId, count, 0);
          latest.current.onChoose(
            leaves
              .map((leaf) => leaf.properties?.cui)
              .filter((cui): cui is string => typeof cui === 'string')
          );
          return;
        }
        map.easeTo({
          center: feature.geometry.coordinates as [number, number],
          zoom: Math.min(zoom, maxZoom),
          ...ease(),
        });
      });

      if (!current.camera.current) {
        const bounds = zoneBounds(current.points, current.office, current.maxKm);
        if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 12, duration: 0 });
      }
      reportZoom();
      setReady(true);
    });

    latest.current.controls.current = {
      zoomIn: () => map.zoomIn(ease()),
      zoomOut: () => map.zoomOut(ease()),
      showZone: () => {
        movedByUser.current = false;
        const { points, office, maxKm } = latest.current;
        const bounds = zoneBounds(points, office, maxKm);
        if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 12, ...ease() });
      },
    };

    return () => {
      latest.current.controls.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  const { points, office, maxKm, selectedCui, reveal } = props;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    void source(map, 'orgs')?.setData(pointsCollection(points));
    void source(map, 'ring')?.setData(ringData(office, maxKm));
    // New filters frame their results once, unless the user has moved the map since.
    if (!movedByUser.current) {
      const bounds = zoneBounds(points, office, maxKm);
      if (bounds) map.fitBounds(bounds, { padding: 40, maxZoom: 12, ...ease() });
    }
  }, [ready, points, office, maxKm]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    void source(map, 'selected')?.setData(selectedData(points, selectedCui));
  }, [ready, points, selectedCui]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !reveal) return;
    const point = latest.current.points.find((each) => each.cui === reveal.cui);
    if (!point) return;
    const inView = map.getBounds().contains([point.lon, point.lat]);
    if (inView && map.getZoom() >= 11) return;
    map.easeTo({ center: [point.lon, point.lat], zoom: Math.max(map.getZoom(), 11), ...ease() });
  }, [ready, reveal]);

  // MapLibre's stylesheet sets the container to `position: relative` outside Tailwind's layers, so
  // it wins over `absolute inset-0` and the map would have no height.
  return <div ref={container} className="size-full" data-testid="radar-map-canvas" />;
}
