import { Button } from '@ssm-usor/ui/components/button';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import { Map } from 'lucide-react';
import { z } from 'zod';

import { getListWorkplacesQueryKey, useListWorkplaces } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useMe } from '@/features/account/use-me';
import { useAuth } from '@/features/auth/auth-context';
import { fireSafetyDocumentSectionIds } from '@/features/documents/document-sections';
import { DocumentsCard } from '@/features/documents/documents-card';
import { usePlans } from '@/features/evacuation-plan/use-plans';
import { fireSafetyDocumentsFocus, focusSearch } from '@/features/missing-data/focus';

const searchSchema = focusSearch(fireSafetyDocumentsFocus).extend({
  section: z.enum(fireSafetyDocumentSectionIds).optional().catch(undefined),
});

export const Route = createFileRoute('/_authenticated/clienti/$clientId/documente-su/')({
  staticData: { widePage: true },
  validateSearch: searchSchema,
  component: FireSafetyDocumentsPage,
});

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

function FireSafetyDocumentsPage() {
  const { client } = clientRoute.useLoaderData();
  const { section, focus } = Route.useSearch();
  const plans = usePlans(client.id);
  const me = useMe();
  const readOnly = !!client.archivedAt || me.data?.subscription?.access === 'read_only';
  const { key, request } = useApi();
  const workplaces = useListWorkplaces(client.id, {
    request,
    query: {
      queryKey: key(getListWorkplacesQueryKey(client.id)),
      enabled: !section && !readOnly,
    },
  });
  const count = plans.data?.items.length ?? 0;
  const sites =
    workplaces.data?.items.filter(
      (site) => site.officeHasActivity && site.kind === 'fixed_space'
    ) ?? [];
  const canCreate = !readOnly && plans.isSuccess && sites.length > 0;
  const accommodation = ['5510', '5520', '5590'].includes(client.caenCode ?? '');
  const planned = new Set(plans.data?.items.map((plan) => plan.workplaceId));
  const suggested =
    canCreate &&
    sites.some(
      (site) => !planned.has(site.id) && (accommodation || site.currentEmployeeCount > 30)
    );
  const { session } = useAuth();
  // The shell renders this only for a signed-in user.
  if (!session) return null;

  return (
    <div data-testid="fire-safety-documents-page" className="grid gap-4">
      <DocumentsCard
        planCount={count}
        set="fire_safety"
        clientId={client.id}
        userId={session.user.id}
        readOnly={client.archivedAt !== null}
        section={section}
        focus={focus}
      >
        {!section && (count > 0 || canCreate) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <Map className="size-4 shrink-0" />
              Planuri de evacuare
              {count > 0 && <span className="text-muted-foreground">({count})</span>}
            </h2>
            <Button variant="secondary" size="sm" asChild>
              <Link
                to="/planuri-de-evacuare"
                search={{ client: [client.id], add: count === 0 || undefined }}
              >
                {count ? 'Vezi planurile' : 'Adaugă plan'}
              </Link>
            </Button>
            {suggested && (
              <p className="w-full text-sm text-muted-foreground">
                {accommodation
                  ? 'Verifică dacă fiecare cameră de cazare are un plan de evacuare, indiferent de numărul de locuri.'
                  : 'Verifică dacă pe un nivel pot fi simultan peste 30 de persoane sau într-o încăpere cel puțin 50. Numără lucrătorii, clienții și vizitatorii.'}{' '}
                <span className="text-xs">Ordinul MAI nr. 163/2007, art. 29 alin. (1).</span>
              </p>
            )}
          </div>
        )}
      </DocumentsCard>
    </div>
  );
}
