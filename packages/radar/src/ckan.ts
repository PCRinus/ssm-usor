import { basename } from 'node:path';

import { foldText } from '@ssm-usor/contracts';
import { z } from 'zod';

import type { HttpClient } from './http';

export const ckanApi = 'https://data.gov.ro/api/3/action';
export const datasetPage = (name: string) => `https://data.gov.ro/dataset/${name}`;

const resourceSchema = z.object({
  id: z.string(),
  name: z.string().nullable().catch(null),
  url: z.string(),
  created: z.string().nullable().catch(null),
});

const packageSchema = z.object({
  name: z.string(),
  title: z.string().nullable().catch(null),
  metadata_created: z.string(),
  license_id: z.string().nullable().catch(null),
  organization: z.object({ name: z.string() }).nullable().catch(null),
  resources: z.array(resourceSchema),
});

export type CkanPackage = z.infer<typeof packageSchema>;
export type CkanResource = z.infer<typeof resourceSchema>;

export async function packageShow(http: HttpClient, name: string) {
  const response = z
    .object({ result: packageSchema })
    .parse(await http.json(`${ckanApi}/package_show?id=${encodeURIComponent(name)}`));
  return response.result;
}

export async function packageSearch(http: HttpClient, query: string, rows = 20) {
  const url = `${ckanApi}/package_search?q=${encodeURIComponent(query)}&sort=${encodeURIComponent('metadata_created desc')}&rows=${rows}`;
  const response = z
    .object({ result: z.object({ results: z.array(packageSchema) }) })
    .parse(await http.json(url));
  return response.result.results;
}

// The name becomes a file in the cache, so a decoded slash must not lead out of it.
export const fileName = (resource: CkanResource) =>
  basename(decodeURIComponent(new URL(resource.url).pathname.split('/').at(-1) ?? resource.id)) ||
  resource.id;

export const findResource = (dataset: CkanPackage, file: RegExp) =>
  dataset.resources.find((resource) => file.test(fileName(resource).toLowerCase())) ?? null;

// ONRC publishes a dated snapshot as a new dataset each time ("firme-04-11-2026").
export function newestFirmSnapshot(packages: readonly CkanPackage[]) {
  return (
    packages
      .filter(
        (dataset) =>
          /^firme-\d{2}-\d{2}-\d{4}$/u.test(dataset.name) &&
          findResource(dataset, /^od_firme\.csv$/u) !== null
      )
      .sort((a, b) => b.metadata_created.localeCompare(a.metadata_created))[0] ?? null
  );
}

// "situatii_financiare_2025", "situatii_financiare_2024_actualizat", "situatii_financiare2023":
// for each year the newest edition that carries the companies' files.
export function balanceSheetEditions(packages: readonly CkanPackage[]) {
  const editions = new Map<number, CkanPackage>();
  for (const dataset of packages) {
    const year = Number(/^situatii_financiare_?(\d{4})(?:_actualizat)?$/u.exec(dataset.name)?.[1]);
    if (!year || !findResource(dataset, new RegExp(`^web_bl_bs_sl_an${year}\\.txt$`, 'u')))
      continue;
    const current = editions.get(year);
    if (!current || dataset.metadata_created > current.metadata_created)
      editions.set(year, dataset);
  }
  return editions;
}

export const isPurchaseResource = (resource: CkanResource) =>
  /achizitii directe|notificari de atribuire la cumpararea directa/u.test(
    foldText(resource.name ?? '')
  );
