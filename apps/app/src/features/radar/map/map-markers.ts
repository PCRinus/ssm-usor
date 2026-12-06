import { type RadarSignalKind, radarSignalKinds } from '@ssm-usor/contracts';

const forest = '#18342e';
const cream = '#f8f7f1';

// Lucide's own paths (the icons the list shows), drawn into the map's images, which take no DOM.
const iconPaths: Record<RadarSignalKind | 'office', string> = {
  angajeaza:
    '<path d="M2 21a8 8 0 0 1 13.292-6"/><circle cx="10" cy="8" r="5"/><path d="M19 16v6"/><path d="M22 19h-6"/>',
  firma_noua:
    '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244"/><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05"/>',
  crestere: '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  achizitie:
    '<path d="M10 18v-7"/><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M3 22h18"/><path d="M6 18v-7"/>',
  office:
    '<path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/>',
};

const icon = (paths: string, stroke: string, x: number, y: number, size: number) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const svg = (width: number, height: number, viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">${body}</svg>`;

const pinBody =
  'M15 .75 a14.25 14.25 0 0 1 3.6 28.04 L15 34 L11.4 28.79 A14.25 14.25 0 0 1 15 .75z';

// An approximate position, at its locality's centre, has a dashed outline so it never passes
// for a building.
export function pinSvg(kind: RadarSignalKind, approximate: boolean) {
  return svg(
    30,
    35,
    '0 0 30 35',
    `<path d="${pinBody}" fill="#fff" stroke="${forest}" stroke-width="1.5"${
      approximate ? ' stroke-dasharray="3 2.4"' : ''
    }/>${icon(iconPaths[kind], forest, 7, 7, 16)}`
  );
}

export function selectedPinSvg(kind: RadarSignalKind) {
  return svg(
    46,
    51,
    '-8 -8 46 51',
    `<circle cx="15" cy="15" r="19" fill="${cream}"/><circle cx="15" cy="15" r="20" fill="none" stroke="${forest}" stroke-width="2"/><path d="M15 -2 a17 17 0 0 1 4.2 33.5 L15 37 L10.8 31.5 A17 17 0 0 1 15 -2z" fill="${forest}"/>${icon(iconPaths[kind], '#fff', 7, 7, 16)}`
  );
}

export function officeSvg() {
  return svg(
    24,
    24,
    '0 0 24 24',
    `<rect x="1" y="1" width="22" height="22" rx="4" fill="${cream}" stroke="${forest}" stroke-width="2"/>${icon(iconPaths.office, forest, 5, 5, 14)}`
  );
}

const pinImageId = (kind: RadarSignalKind, approximate: boolean) =>
  `pin-${kind}${approximate ? '-apx' : ''}`;

const selectedImageId = (kind: RadarSignalKind) => `selected-${kind}`;

export function markerImages() {
  return [
    ...radarSignalKinds.flatMap((kind) => [
      { id: pinImageId(kind, false), svg: pinSvg(kind, false) },
      { id: pinImageId(kind, true), svg: pinSvg(kind, true) },
      { id: selectedImageId(kind), svg: selectedPinSvg(kind) },
    ]),
    { id: 'office', svg: officeSvg() },
  ];
}
