import {
  defaultOrganizationExportKinds,
  type OrganizationExportChoice,
  organizationExportErrorReasons,
  type OrganizationExportKind,
  organizationExportKindLabels,
  organizationExportKinds,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Checkbox } from '@ssm-usor/ui/components/checkbox';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { Clock, Download, LoaderCircle } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import { apiErrorReason } from '@/api/http';
import { FieldMark } from '@/components/form-field';
import { LoadFailed } from '@/components/load-failed';
import { maskPeople } from '@/components/mask-people';
import { SectionCard } from '@/components/section-card';
import { leaveFor } from '@/features/subscription/leave';

import {
  useCurrentOrganizationExport,
  useDownloadOrganizationExport,
  useRequestOrganizationExport,
} from './api';
import { exportErrorMessage, formatExpiryLine, formatRequestedLine } from './format';

const defaultChoice: OrganizationExportChoice = {
  kinds: [...defaultOrganizationExportKinds],
  includeArchived: false,
};

function preparingMessage(
  requestedByMe: boolean,
  requestedByName: string | null,
  userEmail: string | null
) {
  if (requestedByMe) {
    return userEmail
      ? `Durează câteva minute. Îți scriem la ${userEmail} când e gata, așa că poți închide pagina.`
      : 'Durează câteva minute. Îți scriem pe email când e gata, așa că poți închide pagina.';
  }
  return requestedByName
    ? maskPeople`Durează câteva minute. Trimitem un email către ${requestedByName} când e gata, așa că poți închide pagina.`
    : 'Durează câteva minute. Trimitem un email persoanei care a cerut arhiva când e gata, așa că poți închide pagina.';
}

export function OrganizationExportPage({ userEmail }: { userEmail: string | null }) {
  const current = useCurrentOrganizationExport();
  const requestExport = useRequestOrganizationExport();
  const downloadExport = useDownloadOrganizationExport();
  const [choosingNew, setChoosingNew] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [actionNotice, setActionNotice] = useState<{
    archiveKey: string;
    variant: 'destructive' | 'info';
    message: string;
  } | null>(null);

  if (current.isPending) return <Skeleton className="h-64 w-full" />;
  if (current.isError && !current.data) {
    return (
      <LoadFailed
        error={current.error}
        busy={current.isFetching}
        onRetry={() => void current.refetch()}
      >
        Nu am putut încărca starea arhivei.
      </LoadFailed>
    );
  }

  const archive = current.data.archive;
  const archiveKey = archive ? `${archive.id}:${archive.state}` : 'none';
  const visibleNotice = actionNotice?.archiveKey === archiveKey ? actionNotice : null;

  async function submitChoice(choice: OrganizationExportChoice) {
    setActionNotice(null);
    try {
      await requestExport.mutateAsync({ data: choice });
      setChoosingNew(false);
    } catch (cause) {
      setActionNotice({
        archiveKey,
        variant: 'destructive',
        message: exportErrorMessage(cause, 'request'),
      });
    }
  }

  async function handleDownload(exportId: string) {
    setActionNotice(null);
    setDownloading(true);
    try {
      const link = await downloadExport(exportId);
      leaveFor(link.url);
    } catch (cause) {
      const expired = apiErrorReason(cause) === organizationExportErrorReasons.expired;
      setActionNotice({
        archiveKey: expired ? 'none' : archiveKey,
        variant: expired ? 'info' : 'destructive',
        message: exportErrorMessage(cause, 'download'),
      });
    } finally {
      setDownloading(false);
    }
  }

  if (archive?.state === 'preparing') {
    return (
      <SectionCard
        title="Pregătim arhiva"
        help="organizatie.export-date"
        data-testid="organization-export-card"
      >
        <div
          role="status"
          data-testid="organization-export-preparing"
          className="flex items-start gap-3"
        >
          <LoaderCircle
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground"
          />
          <p className="max-w-[68ch] text-sm leading-relaxed">
            {preparingMessage(archive.requestedByMe, archive.requestedByName, userEmail)}
          </p>
        </div>
      </SectionCard>
    );
  }

  if (archive?.state === 'ready' && !choosingNew) {
    return (
      <SectionCard
        title="Arhiva e gata"
        help="organizatie.export-date"
        data-testid="organization-export-card"
      >
        {archive.replacementFailed && (
          <Notice variant="warning" data-testid="organization-export-replacement-failed">
            Arhiva nouă nu a putut fi pregătită. Poți descărca în continuare arhiva de dinainte sau
            poți pregăti alta.
          </Notice>
        )}
        <div data-testid="organization-export-ready" className="grid gap-4">
          <div className="grid gap-1.5">
            <p data-testid="organization-export-meta" className="text-sm text-foreground">
              {archive.requestedByName
                ? maskPeople`Cerută de ${archive.requestedByName}`
                : 'Cerută'}{' '}
              {formatRequestedLine(archive.requestedAt, archive.sizeBytes)}
            </p>
            <p
              data-testid="organization-export-expiry"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Clock aria-hidden="true" className="size-4 shrink-0" />
              <span>{formatExpiryLine(archive.expiresAt)}</span>
            </p>
          </div>
          {visibleNotice && (
            <Notice variant={visibleNotice.variant} data-testid="organization-export-error">
              {visibleNotice.message}
            </Notice>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="default"
              data-testid="organization-export-download"
              disabled={downloading}
              onClick={() => void handleDownload(archive.id)}
              className="max-sm:w-full"
            >
              <Download aria-hidden="true" />
              {downloading ? 'Se pregătește descărcarea…' : 'Descarcă arhiva'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              data-testid="organization-export-prepare-new"
              disabled={downloading}
              onClick={() => {
                setActionNotice(null);
                setChoosingNew(true);
              }}
              className="max-sm:w-full"
            >
              Pregătește o arhivă nouă
            </Button>
          </div>
        </div>
      </SectionCard>
    );
  }

  const initialChoice = archive ? archive.choice : defaultChoice;
  const formKey = archive ? `${archive.id}-${choosingNew ? 'new' : archive.state}` : 'default';

  return (
    <SectionCard
      title="Arhiva organizației"
      help="organizatie.export-date"
      data-testid="organization-export-card"
    >
      {archive?.state === 'failed' && (
        <div data-testid="organization-export-failed" className="grid gap-3 border-b pb-5">
          <Notice variant="destructive">
            Nu am reușit să pregătim arhiva. Știm deja de problemă și ne ocupăm de ea.
          </Notice>
          <div>
            <Button
              type="button"
              variant="secondary"
              data-testid="organization-export-retry"
              disabled={requestExport.isPending}
              onClick={() => void submitChoice(archive.choice)}
              className="max-sm:w-full"
            >
              Încearcă din nou
            </Button>
          </div>
        </div>
      )}
      <ExportChoiceForm
        key={formKey}
        initialChoice={initialChoice}
        pending={requestExport.isPending}
        notice={visibleNotice}
        onSubmit={(choice) => void submitChoice(choice)}
        onCancel={
          archive?.state === 'ready'
            ? () => {
                setActionNotice(null);
                setChoosingNew(false);
              }
            : undefined
        }
      />
    </SectionCard>
  );
}

function ExportChoiceForm({
  initialChoice,
  pending,
  notice,
  onSubmit,
  onCancel,
}: {
  initialChoice: OrganizationExportChoice;
  pending: boolean;
  notice: { variant: 'destructive' | 'info'; message: string } | null;
  onSubmit: (choice: OrganizationExportChoice) => void;
  onCancel?: () => void;
}) {
  const [selectedKinds, setSelectedKinds] = useState<Set<OrganizationExportKind>>(
    () => new Set(initialChoice.kinds)
  );
  const [includeArchived, setIncludeArchived] = useState(initialChoice.includeArchived);

  function toggleKind(kind: OrganizationExportKind, checked: boolean) {
    setSelectedKinds((current) => {
      const next = new Set(current);
      if (checked) next.add(kind);
      else next.delete(kind);
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const kinds = organizationExportKinds.filter((kind) => selectedKinds.has(kind));
    if (kinds.length === 0) return;
    onSubmit({ kinds, includeArchived });
  }

  return (
    <form onSubmit={handleSubmit} data-testid="organization-export-form" className="grid gap-5">
      <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
        Descarci toate datele organizației într-un singur fișier .zip, ca să le păstrezi la tine.
      </p>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium text-foreground">
          Bifează ce intră în arhivă
          <FieldMark mark="required" />
        </legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {organizationExportKinds.map((kind) => {
            const id = `export-kind-${kind}`;
            return (
              <div key={kind} className="flex items-center gap-2.5">
                <Checkbox
                  id={id}
                  data-testid={id}
                  checked={selectedKinds.has(kind)}
                  disabled={pending}
                  onCheckedChange={(checked) => toggleKind(kind, checked === true)}
                />
                <label htmlFor={id} className="cursor-pointer text-sm leading-snug select-none">
                  {organizationExportKindLabels[kind]}
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>
      <div className="flex items-start gap-2.5 border-t pt-4">
        <Checkbox
          id="export-include-archived"
          data-testid="export-include-archived"
          className="mt-0.5"
          checked={includeArchived}
          disabled={pending}
          onCheckedChange={(checked) => setIncludeArchived(checked === true)}
        />
        <label
          htmlFor="export-include-archived"
          className="cursor-pointer text-sm leading-snug select-none"
        >
          Adaugă și clienții arhivați și lucrătorii plecați
        </label>
      </div>
      <p className="max-w-[68ch] text-sm text-muted-foreground">
        Durează câteva minute. Îți scriem pe email când e gata.
      </p>
      {notice && (
        <Notice variant={notice.variant} data-testid="organization-export-error">
          {notice.message}
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          variant="default"
          data-testid="organization-export-submit"
          disabled={selectedKinds.size === 0 || pending}
          className="max-sm:w-full"
        >
          {pending ? 'Se pornește pregătirea…' : 'Pregătește arhiva'}
        </Button>
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            data-testid="organization-export-cancel"
            disabled={pending}
            onClick={onCancel}
            className="max-sm:w-full"
          >
            Renunță
          </Button>
        )}
      </div>
    </form>
  );
}
