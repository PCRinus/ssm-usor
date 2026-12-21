import { Award, Building2, CreditCard, Download, Landmark, UsersRound } from 'lucide-react';

export const organizationSections = [
  { to: '/organizatie/echipa', label: 'Echipă', icon: UsersRound, ownerOnly: false },
  { to: '/organizatie/date-firma', label: 'Date firmă', icon: Building2, ownerOnly: false },
  { to: '/organizatie/abilitari', label: 'Abilitări', icon: Award, ownerOnly: false },
  { to: '/organizatie/abonament', label: 'Abonament', icon: CreditCard, ownerOnly: false },
  { to: '/organizatie/raport-itm', label: 'Raport ITM', icon: Landmark, ownerOnly: true },
  { to: '/organizatie/export-date', label: 'Export date', icon: Download, ownerOnly: true },
] as const;

export const visibleOrganizationSections = (isOwner: boolean) =>
  organizationSections.filter((section) => isOwner || !section.ownerOnly);
