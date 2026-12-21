import {
  type ListRadarQuery,
  type RadarSettings,
  type RadarSignalKind,
  radarSignalKinds,
} from '@ssm-usor/contracts';
import { Radar, Ruler } from 'lucide-react';

import type { ListFilterFacet, ListFilterValues } from '@/components/list-filters/types';

import { radarDistanceOptions } from './radar-distance';
import { radarKindLabels } from './radar-signal';

export { radarDistanceOptions };

export const radarFilterKeys = ['kinds', 'km'] as const;

export type RadarFilterKey = (typeof radarFilterKeys)[number];

// A kind turned off in the zone is never listed, so it is not offered either; distance needs the
// office to measure from. Until the zone is known the distance stays offered, so that a distance
// in the address is not dropped from the first request.
export function radarFacets(
  settings: RadarSettings | undefined
): ListFilterFacet<RadarFilterKey>[] {
  const kinds = radarSignalKinds.filter((kind) => !settings?.disabledKinds.includes(kind));
  return [
    {
      key: 'kinds',
      label: 'Tip de semnal',
      icon: Radar,
      column: 'left',
      options: kinds.map((kind) => ({ value: kind, label: radarKindLabels[kind] })),
    },
    ...(!settings || settings.office
      ? [
          {
            key: 'km',
            label: 'Distanță față de birou',
            icon: Ruler,
            column: 'right',
            single: true,
            options: radarDistanceOptions.map((km) => ({
              value: km,
              label: `Până la ${km} km`,
            })),
          } satisfies ListFilterFacet<RadarFilterKey>,
        ]
      : []),
  ];
}

export function radarListFilters(values: ListFilterValues<RadarFilterKey>) {
  const kinds = values.kinds?.filter((kind): kind is RadarSignalKind =>
    (radarSignalKinds as readonly string[]).includes(kind)
  );
  const km = Number(values.km?.[0]);
  return {
    ...(kinds && kinds.length > 0 ? { kinds: kinds.join(',') } : {}),
    ...(Number.isFinite(km) && km > 0 ? { maxKm: km } : {}),
  } satisfies Partial<Record<keyof ListRadarQuery, unknown>>;
}
