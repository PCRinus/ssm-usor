import {
  BriefcaseBusiness,
  ClipboardCheck,
  ClipboardList,
  FileSignature,
  FileText,
  FireExtinguisher,
  Flame,
  FolderOpen,
  IdCard,
  type LucideIcon,
  MapPin,
  Siren,
  Smartphone,
  UsersRound,
} from 'lucide-react';

export const clientSectionPages = {
  workers: { to: '/clienti/$clientId/angajati', title: 'Lucrători' },
  training: { to: '/clienti/$clientId/instruire', title: 'Program de instruire și responsabili' },
  trainings: { to: '/clienti/$clientId/instruiri-tinute', title: 'Instruiri ținute' },
  portal: { to: '/clienti/$clientId/portal', title: 'Portal și semnături' },
  workAccidents: { to: '/clienti/$clientId/accidente-de-munca', title: 'Accidente de muncă' },
  documents: { to: '/clienti/$clientId/documente-ssm', title: 'Documentație SSM' },
  fireSafetyDocuments: { to: '/clienti/$clientId/documente-su', title: 'Documentație SU' },
  contract: { to: '/clienti/$clientId/contract', title: 'Contract' },
  files: { to: '/clienti/$clientId/alte-documente', title: 'Alte documente' },
  details: { to: '/clienti/$clientId/detalii', title: 'Firmă și puncte de lucru' },
  fireSafetyMeans: { to: '/clienti/$clientId/mijloace-de-aparare', title: 'Mijloace de apărare' },
  positions: { to: '/clienti/$clientId/posturi', title: 'Posturi și riscuri' },
} as const;

export type ClientSectionPage = keyof typeof clientSectionPages;

export const workplacesAnchor = 'puncte-de-lucru';

export type ClientSectionRow = {
  key: string;
  page: ClientSectionPage;
  label: string;
  // What the section holds, for a row whose state is not known yet.
  description: string;
  icon: LucideIcon;
  hash?: string;
  ownerOnly?: boolean;
};

export type ClientSectionGroup = { title: string; rows: readonly ClientSectionRow[] };

// The service contract is an owner's (ADR 007).
export const clientSectionGroups: readonly ClientSectionGroup[] = [
  {
    title: 'Lucrători și instruiri',
    rows: [
      {
        key: 'workers',
        page: 'workers',
        label: 'Lucrători',
        description: 'Lista lucrătorilor, cu instruirile și testele lor',
        icon: UsersRound,
      },
      {
        key: 'training',
        page: 'training',
        label: 'Program de instruire și responsabili',
        description: 'Periodicitatea instruirilor și persoanele numite',
        icon: ClipboardList,
      },
      {
        key: 'trainings',
        page: 'trainings',
        label: 'Instruiri ținute',
        description: 'Sesiunile de instruire, cu cine a participat',
        icon: ClipboardCheck,
      },
      {
        key: 'portal',
        page: 'portal',
        label: 'Portal și semnături',
        description: 'Accesul lucrătorilor în portal și ce au de semnat',
        icon: Smartphone,
      },
      {
        key: 'workAccidents',
        page: 'workAccidents',
        label: 'Accidente de muncă',
        description: 'Evenimentele anunțate, cu pașii și termenele lor',
        icon: Siren,
      },
    ],
  },
  {
    title: 'Documentație',
    rows: [
      {
        key: 'documents',
        page: 'documents',
        label: 'Documentație SSM',
        description: 'Documentele de securitate și sănătate în muncă',
        icon: FileText,
      },
      {
        key: 'fireSafetyDocuments',
        page: 'fireSafetyDocuments',
        label: 'Documentație SU',
        description: 'Documentele pentru situații de urgență',
        icon: FireExtinguisher,
      },
      {
        key: 'contract',
        page: 'contract',
        label: 'Contract',
        description: 'Contractul de servicii cu clientul',
        icon: FileSignature,
        ownerOnly: true,
      },
      {
        key: 'files',
        page: 'files',
        label: 'Alte documente',
        description: 'Fișierele încărcate pentru client',
        icon: FolderOpen,
      },
    ],
  },
  {
    title: 'Datele clientului',
    rows: [
      {
        key: 'company',
        page: 'details',
        label: 'Firmă, reprezentant și contacte',
        description: 'Datele firmei, reprezentantul legal și persoanele de contact',
        icon: IdCard,
      },
      {
        key: 'workplaces',
        page: 'details',
        label: 'Puncte de lucru',
        description: 'Sediul și locurile unde se lucrează',
        icon: MapPin,
        hash: workplacesAnchor,
      },
      {
        key: 'fireSafetyMeans',
        page: 'fireSafetyMeans',
        label: 'Mijloace de apărare',
        description: 'Stingătoarele, instalațiile și verificările lor',
        icon: Flame,
      },
      {
        key: 'positions',
        page: 'positions',
        label: 'Posturi și riscuri',
        description: 'Posturile, cu riscurile și echipamentul fiecăruia',
        icon: BriefcaseBusiness,
      },
    ],
  },
];

export const visibleRows = (rows: readonly ClientSectionRow[], isOwner: boolean) =>
  rows.filter((row) => isOwner || !row.ownerOnly);

// The neighbours of a page are the rows before and after its own in its group; a page that
// several rows lead to (the company and its workplaces) is passed over as one. A specialist who
// opens the contract by its address still gets its neighbours, though the home hides its row.
export function sectionNeighbours(page: ClientSectionPage, isOwner: boolean) {
  for (const group of clientSectionGroups) {
    const rows = group.rows.filter((row) => isOwner || !row.ownerOnly || row.page === page);
    const first = rows.findIndex((row) => row.page === page);
    if (first === -1) continue;
    const last = rows.map((row) => row.page).lastIndexOf(page);
    return { previous: rows[first - 1] ?? null, next: rows[last + 1] ?? null };
  }
  return { previous: null, next: null };
}

const pageByRoute = new Map(
  Object.entries(clientSectionPages).map(([page, { to }]) => [
    `/_authenticated${to}`,
    page as ClientSectionPage,
  ])
);

export const sectionPageOfRoute = (routeId: string) => pageByRoute.get(routeId) ?? null;
