import { type LucideIcon, Megaphone, Settings } from 'lucide-react';
import { z } from 'zod';

import type { MeResponseFeatures } from '@/api/generated/api';
import { navigation } from '@/app/navigation';
import {
  clientSectionGroups,
  type ClientSectionPage,
  clientSectionPages,
  visibleRows,
} from '@/features/clients/client-sections';
import { employeeSections } from '@/features/employees/employee-sections';
import { visibleOrganizationSections } from '@/features/organization/organization-sections';
import {
  settingsLink,
  type SettingsSection,
  visibleSettingsSections,
} from '@/features/settings/settings-search';
import { settingsSectionCopy } from '@/features/settings/settings-sections';

type NavigationEntry = (typeof navigation)[number]['entries'][number];
type NavigationChild = Extract<NavigationEntry, { children: unknown }>['children'][number];
type AppPageTo =
  | NavigationEntry['to']
  | NavigationChild['to']
  | ReturnType<typeof visibleOrganizationSections>[number]['to']
  | '/actualizari';
type ClientSectionTo = (typeof clientSectionPages)[ClientSectionPage]['to'];
type WorkerTabTo = (typeof employeeSections)[number]['to'];

export type PageLink =
  | { to: AppPageTo }
  | ReturnType<typeof settingsLink>
  | { to: ClientSectionTo; params: { clientId: string }; hash?: string }
  | { to: WorkerTabTo; params: { clientId: string; employeeId: string } };

// A recent page keeps only this, and is found again in the registry, so the owner-only and
// feature rules of the day apply to it.
export const pageRefSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('app'), to: z.string() }),
  z.object({ scope: z.literal('settings'), section: z.string().optional() }),
  z.object({
    scope: z.literal('client'),
    clientId: z.string(),
    clientName: z.string().optional(),
    section: z.string(),
  }),
  z.object({
    scope: z.literal('worker'),
    clientId: z.string(),
    employeeId: z.string(),
    employeeName: z.string().optional(),
    to: z.string(),
  }),
]);

export type PageRef = z.infer<typeof pageRefSchema>;

export interface SearchPage {
  id: string;
  label: string;
  context?: string;
  icon: LucideIcon;
  keywords: readonly string[];
  link: PageLink;
  ref: PageRef;
}

export interface Access {
  isOwner: boolean;
  features: MeResponseFeatures | undefined;
  impersonating?: boolean;
}

export interface PagesContext extends Access {
  client?: { id: string; name?: string };
  worker?: { clientId: string; id: string; name?: string };
}

const appKeywords: Partial<Record<AppPageTo, readonly string[]>> = {
  '/dashboard': ['acasă'],
  '/angajati': ['angajați', 'salariați'],
  '/importuri': ['scanare', 'dosare'],
  '/semnaturi': ['de semnat'],
  '/oferte': ['potențiali clienți'],
  '/radar': ['firme noi'],
  '/instructiuni': ['IPSSM', 'IPSU'],
  '/evaluari-de-risc': ['riscuri'],
  '/teste': ['întrebări'],
  '/legislatie': ['legi', 'acte normative'],
  '/organizatie/echipa': ['colegi', 'membri', 'invitații'],
  '/organizatie/date-firma': ['CUI', 'sediu'],
  '/organizatie/abilitari': ['certificate'],
  '/organizatie/abonament': ['facturi', 'plată'],
  '/organizatie/raport-itm': ['raport semestrial'],
  '/organizatie/export-date': ['arhivă', 'backup', 'descărcare', 'zip'],
  '/actualizari': ['noutăți'],
};

const settingsKeywords: Record<SettingsSection, readonly string[]> = {
  profil: ['profilul meu', 'cont', 'titlu profesional'],
  securitate: [
    'parolă',
    'autentificare în doi pași',
    '2FA',
    'cod',
    'aplicație de autentificare',
    'OTP',
    'TOTP',
  ],
  confidentialitate: ['analiza utilizării', 'înregistrarea sesiunilor', 'GDPR'],
  documente: ['marca ssm ușor', 'subsol', 'branding'],
  ghiduri: ['ghid de configurare'],
};

const clientSectionKeywords: Record<string, readonly string[]> = {
  workers: ['angajați'],
  training: ['periodicitate'],
  trainings: ['sesiuni'],
  portal: ['invitații'],
  workAccidents: ['FIAM', 'evenimente'],
  fireSafetyDocuments: ['PSI'],
  contract: ['prestări servicii'],
  files: ['fișiere'],
  company: ['CUI', 'administrator'],
  workplaces: ['sediu', 'adrese'],
  fireSafetyMeans: ['stingătoare', 'hidranți'],
  positions: ['funcții', 'EIP'],
};

const workerTabKeywords: Partial<Record<WorkerTabTo, readonly string[]>> = {
  '/clienti/$clientId/angajati/$employeeId': ['CNP', 'date personale'],
  '/clienti/$clientId/angajati/$employeeId/portal': ['invitație'],
};

function appPage(to: AppPageTo, label: string, icon: LucideIcon, context?: string): SearchPage {
  return {
    id: `page:${to}`,
    label,
    context,
    icon,
    keywords: appKeywords[to] ?? [],
    link: { to },
    ref: { scope: 'app', to },
  };
}

function appPages({ isOwner, features, impersonating }: Access): SearchPage[] {
  const pages: SearchPage[] = [];
  for (const group of navigation) {
    for (const entry of group.entries) {
      if (entry.ownerOnly && !isOwner) continue;
      if ('feature' in entry && features?.[entry.feature] !== true) continue;
      pages.push(
        appPage(entry.to, entry.label, entry.icon, 'label' in group ? group.label : undefined)
      );
      if ('children' in entry) {
        for (const child of entry.children) {
          pages.push(appPage(child.to, child.label, child.icon, entry.label));
        }
      }
    }
  }
  for (const section of visibleOrganizationSections(isOwner)) {
    pages.push(appPage(section.to, section.label, section.icon, 'Organizație'));
  }
  pages.push(appPage('/actualizari', 'Actualizări', Megaphone), ...settingsPages(impersonating));
  return pages;
}

function settingsPages(impersonating = false): SearchPage[] {
  return [
    {
      id: 'settings',
      label: 'Setări',
      context: 'Contul tău',
      icon: Settings,
      keywords: ['preferințe'],
      link: settingsLink('profil'),
      ref: { scope: 'settings' },
    },
    ...visibleSettingsSections(impersonating).map((section): SearchPage => ({
      id: `settings:${section}`,
      ...settingsSectionCopy[section],
      context: 'Setări',
      keywords: settingsKeywords[section],
      link: settingsLink(section),
      ref: { scope: 'settings', section },
    })),
  ];
}

function clientPages(isOwner: boolean, client: { id: string; name?: string }): SearchPage[] {
  return clientSectionGroups.flatMap((group) =>
    visibleRows(group.rows, isOwner).map((row) => ({
      id: `client-section:${client.id}:${row.key}`,
      label: row.label,
      context: client.name,
      icon: row.icon,
      keywords: clientSectionKeywords[row.key] ?? [],
      link: {
        to: clientSectionPages[row.page].to,
        params: { clientId: client.id },
        hash: row.hash,
      },
      ref: { scope: 'client', clientId: client.id, clientName: client.name, section: row.key },
    }))
  );
}

function workerPages(worker: { clientId: string; id: string; name?: string }): SearchPage[] {
  return employeeSections.map((section) => ({
    id: `worker-tab:${worker.id}:${section.to}`,
    label: section.label,
    context: worker.name,
    icon: section.icon,
    keywords: workerTabKeywords[section.to] ?? [],
    link: { to: section.to, params: { clientId: worker.clientId, employeeId: worker.id } },
    ref: {
      scope: 'worker',
      clientId: worker.clientId,
      employeeId: worker.id,
      employeeName: worker.name,
      to: section.to,
    },
  }));
}

export function buildPagesRegistry({ client, worker, ...access }: PagesContext): SearchPage[] {
  return [
    ...appPages(access),
    ...(client ? clientPages(access.isOwner, client) : []),
    ...(worker ? workerPages(worker) : []),
  ];
}

export function resolvePageRef(ref: PageRef, access: Access): SearchPage | undefined {
  switch (ref.scope) {
    case 'app':
      return appPages(access).find((page) => page.link.to === ref.to);
    case 'settings':
      return settingsPages(access.impersonating).find(
        (page) => page.ref.scope === 'settings' && page.ref.section === ref.section
      );
    case 'client':
      return clientPages(access.isOwner, { id: ref.clientId, name: ref.clientName }).find(
        (page) => page.ref.scope === 'client' && page.ref.section === ref.section
      );
    case 'worker':
      return workerPages({
        clientId: ref.clientId,
        id: ref.employeeId,
        name: ref.employeeName,
      }).find((page) => page.link.to === ref.to);
  }
}
