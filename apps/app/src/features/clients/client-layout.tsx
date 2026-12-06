import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { cn } from '@ssm-usor/ui/lib/utils';
import {
  type ErrorComponentProps,
  getRouteApi,
  Link,
  Outlet,
  useMatches,
} from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { keepOpener } from '@/app/opener';
import { NotFound, RouteError } from '@/app/route-states';
import { BackLink } from '@/components/back-link';
import { TabContent } from '@/components/tab-content';
import { useMe } from '@/features/account/use-me';
import { useEndWayBackOutside } from '@/features/missing-data/way-back';

import { CurrentClientHeaderFact } from './client-fact';
import {
  type ClientSectionPage,
  clientSectionPages,
  type ClientSectionRow,
  sectionNeighbours,
  sectionPageOfRoute,
} from './client-sections';
import { RecordHeader } from './record-header';

const clientRoute = getRouteApi('/_authenticated/clienti/$clientId');

export function ClientLayout() {
  const { client } = clientRoute.useLoaderData();
  // Forms such as the new employee page stand on their own, and name the client themselves.
  const fullPage = useMatches({
    select: (matches) => matches.some((match) => match.staticData.fullPage),
  });
  const page = useMatches({
    select: (matches) =>
      matches.map((match) => sectionPageOfRoute(match.routeId)).find(Boolean) ?? null,
  });
  const me = useMe();
  useEndWayBackOutside(client.id, me.data?.user.id);
  // The client's home draws its own header, with the client's actions.
  if (fullPage || !page) return <Outlet />;
  return <ClientSection page={page} isOwner={me.data?.membership?.role === 'owner'} />;
}

function ClientSection({ page, isOwner }: { page: ClientSectionPage; isOwner: boolean }) {
  const { client } = clientRoute.useLoaderData();
  const tabBlock = useMatches({
    select: (matches) => matches.some((match) => match.staticData.tabBlock),
  });
  const neighbours = sectionNeighbours(page, isOwner);
  return (
    <div data-testid="client-page" data-section={page}>
      <div className="mb-1 space-y-5">
        <RecordHeader
          back={
            <BackLink
              to="/clienti/$clientId"
              params={{ clientId: client.id }}
              label="Înapoi la client"
            />
          }
          title={clientSectionPages[page].title}
          facts={<CurrentClientHeaderFact />}
          actionsWidth="wide"
          actions={
            <SectionSteps {...neighbours} label="Secțiunile vecine" testId="client-section-steps" />
          }
        />
        {client.archivedAt && (
          <Notice variant="warning" data-testid="client-archived-banner" title="Client arhivat">
            Datele și documentele lui pot fi consultate și descărcate, dar nu modificate.
          </Notice>
        )}
      </div>
      <TabContent block={tabBlock}>
        <Outlet />
      </TabContent>
      <SectionSteps
        {...neighbours}
        label="Secțiunea anterioară și următoare"
        testId="client-section-steps-bottom"
        className="mt-8"
      />
    </div>
  );
}

const stepLink =
  'inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-forest underline-offset-4 hover:underline sm:min-h-9';

function SectionSteps({
  previous,
  next,
  label,
  testId,
  className,
}: {
  previous: ClientSectionRow | null;
  next: ClientSectionRow | null;
  label: string;
  testId: string;
  className?: string;
}) {
  const { client } = clientRoute.useLoaderData();
  if (!previous && !next) return null;
  return (
    <nav
      aria-label={label}
      data-testid={testId}
      className={cn('flex w-full items-center justify-between gap-x-6', className)}
    >
      {previous ? (
        <Link
          to={clientSectionPages[previous.page].to}
          params={{ clientId: client.id }}
          hash={previous.hash}
          state={keepOpener}
          rel="prev"
          data-testid="client-section-previous"
          className={stepLink}
        >
          <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
          {previous.label}
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link
          to={clientSectionPages[next.page].to}
          params={{ clientId: client.id }}
          hash={next.hash}
          state={keepOpener}
          rel="next"
          data-testid="client-section-next"
          className={cn(stepLink, 'text-right')}
        >
          {next.label}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      )}
    </nav>
  );
}

export function ClientNotFound() {
  return (
    <NotFound
      testId="client-not-found"
      title="Clientul nu a fost găsit"
      description="Nu există niciun client activ cu acest identificator în organizația ta."
      action={
        <Button size="lg" asChild>
          <Link to="/clienti">Înapoi la clienți</Link>
        </Button>
      }
    />
  );
}

export function ClientError({ error }: ErrorComponentProps) {
  return (
    <RouteError
      error={error}
      testId="client-error"
      title="Clientul nu a putut fi încărcat"
      retryTestId="client-retry"
      explainForbidden
      back={<BackLink to="/clienti" label="Înapoi la clienți" />}
    />
  );
}
