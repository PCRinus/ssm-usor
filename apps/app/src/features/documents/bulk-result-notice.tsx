import {
  type BuiltInDocumentTypeKey,
  type ClientDocumentJob,
  type ClientDocumentJobItem,
  countOf,
  type DocumentSet,
  numberedTitle,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { X } from 'lucide-react';
import { useState } from 'react';

import { openedHere } from '@/app/opener';

import { DocumentMissingRows } from './document-missing-rows';
import { documentLink, documentSetCopy } from './document-sets';

function reasonSummary(item: ClientDocumentJobItem) {
  switch (item.reason) {
    case 'unfilled_text':
      return 'conține „DE COMPLETAT”';
    case 'missing_data':
      return 'lipsesc date';
    case 'edited_draft':
      return 'ciornă modificată de mână';
    case 'stale_draft':
      return 'trebuie actualizat înainte de emitere';
    case 'pdf_unavailable':
      return 'nu s-a putut genera PDF-ul';
    case 'no_draft':
      return 'ciorna s-a schimbat între timp';
    case 'client_archived':
      return 'clientul a fost arhivat';
    default:
      return item.detail?.replace(/\.$/, '') ?? 'nu s-a putut finaliza';
  }
}

function partialHeading(job: ClientDocumentJob) {
  const parts: string[] = [];
  if (job.action === 'issue') {
    parts.push(
      job.done === 0
        ? 'Nicio ciornă nu a fost emisă'
        : `${countOf(job.done, 'ciornă emisă', 'ciorne emise')}`
    );
    if (job.skipped > 0) {
      parts.push(
        job.skipped === 1 ? '1 sărită pentru verificare' : `${job.skipped} sărite pentru verificare`
      );
    }
    if (job.failed > 0) {
      parts.push(job.failed === 1 ? '1 nu s-a putut emite' : `${job.failed} nu s-au putut emite`);
    }
    return parts.join(' · ');
  }
  parts.push(
    job.done === 0
      ? 'Niciun document nu a fost actualizat'
      : `${countOf(job.done, 'document actualizat', 'documente actualizate')}`
  );
  if (job.skipped > 0) {
    parts.push(job.skipped === 1 ? '1 neatins' : `${job.skipped} neatinse`);
  }
  if (job.failed > 0) {
    parts.push(
      job.failed === 1 ? '1 nu s-a putut actualiza' : `${job.failed} nu s-au putut actualiza`
    );
  }
  return parts.join(' · ');
}

export function BulkResultNotice({
  set,
  clientId,
  userId,
  job,
  onDismiss,
}: {
  set: DocumentSet;
  clientId: string;
  userId: string;
  job: ClientDocumentJob;
  onDismiss: () => void;
}) {
  const [expandedMissingId, setExpandedMissingId] = useState<string | null>(null);
  const setLabel = documentSetCopy[set].name;
  const unresolved = job.items.filter((item) => item.status !== 'done');
  const dismissButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      data-testid="pack-bulk-result-dismiss"
      aria-label="Închide mesajul"
      className="-mr-1 shrink-0 text-current opacity-70 hover:bg-transparent hover:opacity-100"
      onClick={onDismiss}
    >
      <X aria-hidden="true" className="size-3.5" />
    </Button>
  );

  if (unresolved.length === 0) {
    const message =
      job.action === 'issue'
        ? job.done === 1
          ? `1 ciornă ${setLabel} a fost emisă.`
          : `${countOf(job.done, 'ciornă', 'ciorne')} ${setLabel} au fost emise.`
        : job.done === 1
          ? `1 document ${setLabel} a fost actualizat.`
          : `${countOf(job.done, 'document', 'documente')} ${setLabel} au fost actualizate.`;
    return (
      <Notice variant="success" data-testid="pack-bulk-result-success" action={dismissButton}>
        {message}
      </Notice>
    );
  }

  const expandedItem = expandedMissingId
    ? unresolved.find((item) => item.documentId === expandedMissingId && item.missing.length > 0)
    : undefined;

  return (
    <div className="grid gap-3" data-testid="pack-bulk-result-partial">
      <Notice
        variant={job.done === 0 && job.failed > 0 ? 'destructive' : 'warning'}
        className="[&_[data-slot=alert-description]]:justify-items-stretch [&_[data-slot=alert-description]>div]:w-full"
        title={
          <span className="flex items-start justify-between gap-2">
            <span>{partialHeading(job)}</span>
            {dismissButton}
          </span>
        }
      >
        <ul className="mt-1.5 grid gap-1.5 text-sm">
          {unresolved.map((item) => {
            const label = numberedTitle(item.typeKey, item.title);
            const hasMissing = item.reason === 'missing_data' && item.missing.length > 0;
            const expanded = expandedMissingId === item.documentId;
            return (
              <li
                key={item.documentId}
                data-testid="pack-bulk-result-item"
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
              >
                <span>
                  {label} – {reasonSummary(item)}
                </span>
                {hasMissing ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 font-medium text-current underline-offset-4"
                    data-testid="pack-bulk-fill-missing"
                    onClick={() => setExpandedMissingId(expanded ? null : item.documentId)}
                  >
                    {expanded ? 'Ascunde datele lipsă' : 'Completează datele'}
                  </Button>
                ) : (
                  item.reason !== 'not_applicable' && (
                    <Link
                      {...documentLink(set, clientId, item.documentId)}
                      state={openedHere}
                      data-testid="pack-bulk-open-document"
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      Deschide
                    </Link>
                  )
                )}
              </li>
            );
          })}
        </ul>
      </Notice>
      {expandedItem && (
        <DocumentMissingRows
          clientId={clientId}
          userId={userId}
          typeKey={expandedItem.typeKey as BuiltInDocumentTypeKey}
          missing={expandedItem.missing}
          testId="pack-bulk-missing-rows"
        />
      )}
    </div>
  );
}
