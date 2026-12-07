import { createFileRoute, Outlet } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/clienti/$clientId/accidente-de-munca')({
  staticData: { title: 'Accidente de muncă' },
  component: Outlet,
});
