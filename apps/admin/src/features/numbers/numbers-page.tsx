import type { AdminNumbers } from '@ssm-usor/contracts';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Label } from '@ssm-usor/ui/components/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouteContext } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { AdminShell } from '@/components/admin-shell';
import { DetailQuery, Section } from '@/components/detail';
import { formatDate } from '@/lib/format';

import { featureLabels, fetchNumbers, type NumbersSearch } from './api';

const sumOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

const organizations = (count: number) => `${count} organization${count === 1 ? '' : 's'}`;

function Bar({ part, whole }: { part: number; whole: number }) {
  return (
    <span aria-hidden="true" className="bg-muted block h-2 overflow-hidden rounded-full">
      <span
        className="bg-primary block h-full rounded-full"
        style={{ width: `${whole === 0 ? 0 : (part / whole) * 100}%` }}
      />
    </span>
  );
}

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

function Headline({
  part,
  whole,
  empty,
  children,
}: {
  part: number;
  whole: number;
  empty: string;
  children: ReactNode;
}) {
  if (whole === 0) return <p className="text-muted-foreground text-sm">{empty}</p>;
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-3xl font-semibold tracking-tight tabular-nums">
          {percent(part, whole)}
        </span>
        <span className="text-sm">{children}</span>
      </p>
      <Bar part={part} whole={whole} />
    </div>
  );
}

function Share({ part, whole }: { part: number; whole: number }) {
  if (whole === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="tabular-nums">
      {part} of {whole}
      <span className="text-muted-foreground"> · {percent(part, whole)}</span>
    </span>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

function OrganizationsNow({ numbers }: { numbers: AdminNumbers }) {
  const { organizations: now, payingByPlan: plans } = numbers;
  const paying = now.paying + now.pastDue;
  return (
    <Section title="Organizations now" testId="numbers-organizations">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Count label="On trial" value={now.trial} />
        <Count label="Awaiting first charge" value={now.planChosen} />
        <Count label="Paying" value={now.paying} />
        <Count label="Payment failing" value={now.pastDue} />
        <Count label="Trial over, no plan" value={now.trialOver} />
        <Count label="Canceled" value={now.canceled} />
        {now.noSubscription > 0 && <Count label="No subscription" value={now.noSubscription} />}
      </dl>
      {paying > 0 && (
        <p className="text-muted-foreground mt-4 text-sm">
          Paying or with a failing payment, by plan: Start {plans.start}, Profesional{' '}
          {plans.profesional}, Enterprise {plans.enterprise}.
        </p>
      )}
    </Section>
  );
}

function NewOrganizations({ weeks }: { weeks: AdminNumbers['newByWeek'] }) {
  const observed = sumOf(weeks.map((week) => week.observed));
  const started = sumOf(weeks.map((week) => week.started));
  const most = Math.max(...weeks.map((week) => week.created));
  return (
    <Section
      title="New organizations"
      description="The last 12 weeks. An organization has started once it makes its first document within 7 days of signing up. One younger than that is not judged yet."
      testId="numbers-new"
    >
      <Headline
        part={started}
        whole={observed}
        empty="No organization signed up more than 7 days ago in these weeks."
      >
        {started} of {organizations(observed)} made a document in the first 7 days
      </Headline>
      {most > 0 && (
        <div className="mt-4 overflow-hidden rounded-lg border">
          <Table aria-label="New organizations by week">
            <TableHeader>
              <TableRow>
                <TableHead>Week of</TableHead>
                <TableHead>New</TableHead>
                <TableHead className="hidden w-1/3 sm:table-cell">
                  <span className="sr-only">New, as a bar</span>
                </TableHead>
                <TableHead>Started</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {weeks.toReversed().map((week) => (
                <TableRow key={week.week} data-testid="numbers-week">
                  <TableCell className="tabular-nums">{formatDate(week.week)}</TableCell>
                  <TableCell className="tabular-nums">{week.created}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {week.created > 0 && <Bar part={week.created} whole={most} />}
                  </TableCell>
                  <TableCell>
                    {week.created > 0 && week.observed === 0 ? (
                      <span className="text-muted-foreground">Too early to say</span>
                    ) : (
                      <Share part={week.started} whole={week.observed} />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Section>
  );
}

function Trials({ trials }: { trials: AdminNumbers['trials'] }) {
  return (
    <Section
      title="Trials that led to a payment"
      description="Trials that ended between 7 and 97 days ago. A first payment counts up to 7 days after the trial’s end, because the first charge falls on its last day and can wait for the bank."
      testId="numbers-trials"
    >
      <Headline part={trials.converted} whole={trials.ended} empty="No trial ended in this period.">
        {trials.converted} of {trials.ended} trial{trials.ended === 1 ? '' : 's'} led to a payment
      </Headline>
      {trials.paidLater > 0 && (
        <p className="text-muted-foreground mt-3 text-sm">
          {trials.paidLater} more paid later than that.
        </p>
      )}
    </Section>
  );
}

function RepeatUse({ features }: { features: AdminNumbers['repeatUse'] }) {
  return (
    <Section
      title="Organizations that come back"
      description="Of the organizations that used something 31 to 60 days ago, how many used it again in the last 30 days. Paper records typed in and work done by an admin acting as a member are left out."
      testId="numbers-repeat"
    >
      <div className="overflow-hidden rounded-lg border">
        <Table aria-label="Repeat use by feature">
          <TableHeader>
            <TableRow>
              <TableHead>What they used</TableHead>
              <TableHead>Came back</TableHead>
              <TableHead className="hidden w-1/3 sm:table-cell">
                <span className="sr-only">Came back, as a bar</span>
              </TableHead>
              <TableHead>Used it in the last 30 days</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {features.map(({ feature, usedBefore, usedAgain, usedRecently }) => (
              <TableRow key={feature} data-testid={`numbers-repeat-${feature}`}>
                <TableCell className={cn(feature === 'any' && 'font-medium')}>
                  {featureLabels[feature]}
                </TableCell>
                <TableCell>
                  <Share part={usedAgain} whole={usedBefore} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {usedBefore > 0 && <Bar part={usedAgain} whole={usedBefore} />}
                </TableCell>
                <TableCell className="tabular-nums">{usedRecently}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}

const signingOutcomes = [
  ['signed', 'Everything signed'],
  ['partlySigned', 'Code accepted, some of it not signed'],
  ['nothingSigned', 'Code accepted, nothing signed'],
  ['wrongCode', 'Wrong code three times'],
  ['notEntered', 'Code expired without being accepted'],
] as const satisfies readonly (readonly [keyof AdminNumbers['signing'], string])[];

function Signing({ signing }: { signing: AdminNumbers['signing'] }) {
  const total = sumOf(Object.values(signing));
  return (
    <Section
      title="Signing"
      description="What became of each signing code sent in the last 30 days. A signature tried again with the same code counts once. A code that could not be sent leaves no trace here."
      testId="numbers-signing"
    >
      <Headline part={signing.signed} whole={total} empty="No code was sent in this period.">
        {signing.signed} of {total} code{total === 1 ? '' : 's'} ended with everything signed
      </Headline>
      {total > 0 && (
        <dl className="mt-4 divide-y text-sm">
          {signingOutcomes.map(([outcome, label]) => (
            <div key={outcome} className="flex items-baseline justify-between gap-4 py-2">
              <dt>{label}</dt>
              <dd className="shrink-0">
                <Share part={signing[outcome]} whole={total} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Section>
  );
}

function TestOrganizations({ count, counted }: { count: number; counted: boolean }) {
  const what = 'A test organization is a tester’s, an admin’s own, or one without a subscription.';
  if (count === 0) return <>There are no test organizations. {what}</>;
  const subject = `${count} test organization${count === 1 ? '' : 's'}`;
  const verb = count === 1 ? 'is' : 'are';
  return (
    <>
      {subject} {verb} {counted ? 'counted in these totals' : 'left out of these totals'}. {what}
    </>
  );
}

export function NumbersPage({ search }: { search: NumbersSearch }) {
  const { apiRequest } = useRouteContext({ from: '__root__' });
  const navigate = useNavigate({ from: '/numbers' });
  const numbers = useQuery({
    queryKey: ['admin', 'numbers', search],
    queryFn: ({ signal }) => fetchNumbers(search, { ...apiRequest, signal }),
  });

  return (
    <AdminShell testId="numbers-page">
      <div className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight">Numbers</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Totals from the service’s own records, whatever people chose about analytics. No
          organization or person is named.
        </p>
      </div>
      <Label className="mb-4 flex h-8 items-center gap-2 font-normal">
        <Checkbox
          data-testid="numbers-include-tests"
          checked={search.includeTests ?? false}
          onCheckedChange={(checked) =>
            void navigate({ search: { includeTests: checked === true || undefined } })
          }
        />
        Count test organizations too
      </Label>
      <DetailQuery query={numbers} notFound={null}>
        {(data) => (
          <div className="space-y-4">
            <p data-testid="numbers-tests" className="text-muted-foreground text-sm">
              <TestOrganizations count={data.tests} counted={search.includeTests ?? false} />
            </p>
            <OrganizationsNow numbers={data} />
            <NewOrganizations weeks={data.newByWeek} />
            <Trials trials={data.trials} />
            <RepeatUse features={data.repeatUse} />
            <Signing signing={data.signing} />
          </div>
        )}
      </DetailQuery>
    </AdminShell>
  );
}
