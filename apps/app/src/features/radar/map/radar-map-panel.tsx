import { countOf, type CountyCode } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { cn } from '@ssm-usor/ui/lib/utils';
import { Building2, LocateFixed, MapPinOff, RotateCw, X } from 'lucide-react';
import { Component, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';

import { type MapPoint, type Office, zoneLabel } from './map-geometry';
import type { RadarMapCamera, RadarMapControls } from './radar-map';

const RadarMap = lazy(() => import('./radar-map'));

class MapBoundary extends Component<{ onFailed: () => void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailed();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface RadarMapPanelProps {
  points: readonly MapPoint[];
  total: number | undefined;
  office: Office | null;
  countyCodes: readonly CountyCode[];
  maxKm: number | undefined;
  selectedCui: string | null;
  // A new object each time, so showing the same organisation again still moves the map.
  reveal: { cui: string } | null;
  nameOf: (cui: string) => string | undefined;
  onSelect: (cui: string) => void;
  camera: React.RefObject<RadarMapCamera | null>;
  phone: boolean;
  height: string;
}

function ApproximateSwatch() {
  return (
    <svg width="18" height="21" viewBox="0 0 30 35" aria-hidden="true" className="-my-0.5">
      <path
        d="M15 .75 a14.25 14.25 0 0 1 3.6 28.04 L15 34 L11.4 28.79 A14.25 14.25 0 0 1 15 .75z"
        fill="#fff"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeDasharray="4.5 3.5"
      />
    </svg>
  );
}

export function RadarMapPanel({
  points,
  total,
  office,
  countyCodes,
  maxKm,
  selectedCui,
  reveal,
  nameOf,
  onSelect,
  camera,
  phone,
  height,
}: RadarMapPanelProps) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<{ canZoomIn: boolean; canZoomOut: boolean } | null>(null);
  const [choosing, setChoosing] = useState<string[] | null>(null);
  const controls = useRef<RadarMapControls | null>(null);
  const chooser = useRef<HTMLDivElement>(null);
  const approximate = points.some((point) => point.precision === 'locality');

  useEffect(() => {
    if (choosing) chooser.current?.querySelector('button')?.focus();
  }, [choosing]);

  const retry = () => {
    setFailed(false);
    setZoom(null);
    setAttempt((value) => value + 1);
  };
  const disabled = failed || zoom === null;

  return (
    <div data-testid="radar-map" className="min-w-0">
      <a
        href="#radar-rezultate"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:m-2 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
      >
        Sari la rezultate
      </a>
      <div
        role="group"
        aria-label="Controale hartă"
        className={cn(
          'flex items-center border-b border-border bg-table-head',
          phone ? 'min-h-12 flex-wrap gap-1.5 px-2 py-2' : 'h-12 gap-2 px-3'
        )}
      >
        <Button
          size="sm"
          variant="secondary"
          className={cn('bg-card', phone && 'h-11 px-2.5')}
          disabled={!zoom?.canZoomIn || failed}
          onClick={() => controls.current?.zoomIn()}
        >
          Mărește
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className={cn('bg-card', phone && 'h-11 px-2.5')}
          disabled={!zoom?.canZoomOut || failed}
          onClick={() => controls.current?.zoomOut()}
        >
          Micșorează
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className={cn('bg-card', phone && 'h-11 px-2.5')}
          disabled={disabled}
          data-testid="radar-map-zone"
          onClick={() => controls.current?.showZone()}
        >
          <LocateFixed aria-hidden="true" />
          Arată zona mea
        </Button>
      </div>
      <div className="relative overflow-hidden bg-background" style={{ height }}>
        {failed ? (
          <div
            data-testid="radar-map-failed"
            className="grid h-full content-center justify-items-center gap-2 px-6 text-center"
          >
            <MapPinOff className="mb-2 size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">Harta nu s-a încărcat.</p>
            <p className="text-sm text-muted-foreground">
              Lista organizațiilor funcționează în continuare.
            </p>
            <Button variant="outline" className="mt-2" onClick={retry}>
              <RotateCw aria-hidden="true" />
              Reîncarcă harta
            </Button>
          </div>
        ) : (
          <MapBoundary key={attempt} onFailed={() => setFailed(true)}>
            <Suspense
              fallback={
                <p className="grid h-full place-items-center text-sm text-muted-foreground">
                  Se încarcă harta…
                </p>
              }
            >
              <RadarMap
                points={points}
                office={office}
                maxKm={maxKm}
                selectedCui={selectedCui}
                reveal={reveal}
                onSelect={(cui) => {
                  setChoosing(null);
                  onSelect(cui);
                }}
                onChoose={setChoosing}
                onFailed={() => setFailed(true)}
                onZoom={setZoom}
                controls={controls}
                camera={camera}
                clusterRadius={phone ? 52 : 44}
                label={`Harta zonei tale, cu ${countOf(points.length, 'organizație', 'organizații')}`}
              />
            </Suspense>
          </MapBoundary>
        )}
        {choosing && (
          <div
            ref={chooser}
            role="dialog"
            aria-label={`${countOf(choosing.length, 'organizație', 'organizații')} în acest punct`}
            data-testid="radar-map-chooser"
            className="absolute inset-x-3 top-3 max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-lg border bg-card p-2 shadow-md"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setChoosing(null);
            }}
          >
            <div className="flex items-center justify-between gap-2 px-2 pb-1">
              <p className="text-sm font-semibold">
                {countOf(choosing.length, 'organizație', 'organizații')} în acest punct
              </p>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Închide lista"
                onClick={() => setChoosing(null)}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <ul className="grid">
              {choosing.map((cui) => (
                <li key={cui}>
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      setChoosing(null);
                      onSelect(cui);
                    }}
                  >
                    {nameOf(cui) ?? `CUI ${cui}`}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div
        className="flex flex-wrap gap-x-4 gap-y-1.5 border-t px-5 pt-3 pb-2 text-[13px] leading-[18px]"
        data-testid="radar-map-legend"
      >
        {office && (
          <span className="inline-flex items-center gap-1.5">
            <span className="grid size-4 place-items-center rounded-[3px] border-[1.5px] border-foreground bg-background">
              <Building2 className="size-3" aria-hidden="true" />
            </span>
            Biroul tău
          </span>
        )}
        {countyCodes.length > 0 && <span>Zona ta: {zoneLabel(countyCodes)}</span>}
        {office && maxKm && (
          <span className="inline-flex items-center gap-1.5">
            <svg width="22" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="21" y2="5" stroke="#547067" strokeWidth="2" />
            </svg>
            Filtru de distanță: {maxKm} km
          </span>
        )}
        {approximate && (
          <span className="inline-flex items-center gap-1.5">
            <ApproximateSwatch />
            Poziție aproximativă
          </span>
        )}
        {total !== undefined && (
          <span className="basis-full text-muted-foreground" data-testid="radar-map-count">
            {points.length === 0
              ? 'Nicio organizație pe hartă'
              : `${points.length} din ${countOf(total, 'organizație', 'organizații')} pe hartă`}
          </span>
        )}
      </div>
      <p className="px-5 pb-3 text-[11px] leading-4 text-muted-foreground">
        ©{' '}
        <a
          href="https://openfreemap.org"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          OpenFreeMap
        </a>{' '}
        ©{' '}
        <a
          href="https://www.openmaptiles.org/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          OpenMapTiles
        </a>{' '}
        Date ©{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          contributorii OpenStreetMap
        </a>
        , poziții{' '}
        <a
          href="https://overturemaps.org"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          Overture Maps Foundation
        </a>
      </p>
    </div>
  );
}
