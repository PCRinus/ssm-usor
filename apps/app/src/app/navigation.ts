import {
  BookOpenText,
  Briefcase,
  Building2,
  ClipboardCheck,
  Handshake,
  LayoutDashboard,
  Map,
  Radar,
  Scale,
  ScanText,
  ShieldAlert,
  Signature,
  UsersRound,
} from 'lucide-react';

import { importSections } from '@/features/imports/list/import-sections';
import { instructionSections } from '@/features/instructions/instruction-sections';
import { testBankSections } from '@/features/knowledge-tests/test-bank-sections';
import { legislationSections } from '@/features/legislation/legislation-sections';

// `ownerOnly`: a specialist has no leads to see (ADR 007). `feature`: shown only when /me says
// the plan and the environment have it, and hidden while that is unknown.
export const navigation = [
  {
    id: 'start',
    entries: [
      {
        to: '/dashboard',
        testId: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        ownerOnly: false,
      },
    ],
  },
  {
    id: 'clients',
    label: 'Clienții tăi',
    entries: [
      { to: '/clienti', testId: 'clients', label: 'Clienți', icon: Briefcase, ownerOnly: false },
      {
        to: '/angajati',
        testId: 'employees',
        label: 'Lucrători',
        icon: UsersRound,
        ownerOnly: false,
      },
      {
        to: '/planuri-de-evacuare',
        testId: 'evacuation-plans',
        label: 'Planuri de evacuare',
        icon: Map,
        ownerOnly: false,
      },
      {
        to: '/importuri',
        testId: 'imports',
        label: 'Importuri AI',
        icon: ScanText,
        ownerOnly: false,
        children: importSections,
      },
      {
        to: '/semnaturi',
        testId: 'signatures',
        label: 'Semnături',
        icon: Signature,
        ownerOnly: false,
      },
      {
        to: '/oferte',
        testId: 'leads',
        label: 'Oferte',
        icon: Handshake,
        ownerOnly: true,
      },
      {
        to: '/radar',
        testId: 'radar',
        label: 'Radar',
        icon: Radar,
        ownerOnly: true,
        feature: 'radar',
      },
    ],
  },
  {
    id: 'library',
    label: 'Biblioteca ta',
    entries: [
      {
        to: '/instructiuni',
        testId: 'instructions',
        label: 'Instrucțiuni proprii',
        icon: BookOpenText,
        ownerOnly: false,
        children: instructionSections,
      },
      {
        to: '/evaluari-de-risc',
        testId: 'risks',
        label: 'Evaluări de risc',
        icon: ShieldAlert,
        ownerOnly: false,
      },
      {
        to: '/teste',
        testId: 'tests',
        label: 'Teste',
        icon: ClipboardCheck,
        ownerOnly: false,
        children: testBankSections,
      },
      {
        to: '/legislatie',
        testId: 'legislatie',
        label: 'Legislație',
        icon: Scale,
        ownerOnly: false,
        children: legislationSections,
      },
    ],
  },
  {
    id: 'firm',
    label: 'Firma ta',
    entries: [
      {
        to: '/organizatie',
        testId: 'organization',
        label: 'Organizație',
        icon: Building2,
        ownerOnly: false,
      },
    ],
  },
] as const;
