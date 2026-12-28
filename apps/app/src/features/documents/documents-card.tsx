import {
  type BuiltInDocumentTypeKey,
  type ClientDocumentJobAction,
  documentNumberOf,
  type DocumentSet,
  documentSetTypeKeys,
  isDatedDocumentType,
  numberedTitle,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { TableCell, TableRow } from '@ssm-usor/ui/components/table';
import { cn } from '@ssm-usor/ui/lib/utils';
import { ChevronDown, ChevronRight, Download, Sparkles } from 'lucide-react';
import { Fragment, type ReactNode, useRef, useState } from 'react';

import {
  getGetDocumentReadinessQueryKey,
  getListClientDocumentsQueryKey,
  getListDocumentsBehindQueryKey,
  getListRiskZonesQueryKey,
  useGetDocumentReadiness,
  useListClientDocuments,
  useListDocumentsBehind,
  useListRiskZones,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useScrollToHash } from '@/app/use-scroll-to-hash';
import { LoadFailed } from '@/components/load-failed';
import { whiteBlock } from '@/components/page-spacing';
import { useMe } from '@/features/account/use-me';
import { useFocusRequest } from '@/features/missing-data/focus';
import { endWayBack } from '@/features/missing-data/way-back';
import { todayIso } from '@/lib/dates';

import { behindInstructions } from './behind-labels';
import { BulkConfirmDialog } from './bulk-confirm-dialog';
import { analyzePackBulk, analyzeSectionBulk } from './bulk-pack';
import { BulkResultNotice } from './bulk-result-notice';
import { DocumentConfirmDialog } from './document-confirm-dialog';
import { appliesAt, type ClientDocument, datedTitle } from './document-labels';
import { DocumentMissingRows } from './document-missing-rows';
import { DocumentReadinessCard, missingDataSectionId } from './document-readiness-card';
import { type BehindRow, DocumentRow } from './document-row';
import type { SectionIdOf } from './document-sections';
import { documentRowId, setParams } from './document-sets';
import { GenerateDocumentsDialog } from './generate-documents-dialog';
import { BulkJobProgress, PackBulkSteps, SectionBulkActions } from './pack-bulk-steps';
import { isEmptyPack, openSection } from './pack-labels';
import { PackLayout } from './pack-layout';
import { MissingDocumentRow, PackTable } from './pack-rows';
import { buildPack, madeForNow, type PackRow, type PackSection } from './pack-status';
import { buildReadinessSections, hasRiskZonesDecidedGap } from './readiness-sections';
import { useClientDocumentJob } from './use-client-document-job';
import { useDocumentActions } from './use-document-actions';

// `readOnly` is an archived client: what exists can still be downloaded.
export function DocumentsCard<Set extends DocumentSet>({
  set,
  clientId,
  userId,
  readOnly,
  section,
  focus,
  planCount = 0,
  packTop,
}: {
  set: Set;
  clientId: string;
  userId: string;
  readOnly: boolean;
  section: SectionIdOf<Set> | undefined;
  planCount?: number;
  focus?: 'generate' | 'missing-data' | BuiltInDocumentTypeKey;
  packTop?: ReactNode;
}) {
  const { request, key: userKey } = useApi();
  const isOwner = useMe().data?.membership?.role === 'owner';
  const documents = useListClientDocuments(clientId, setParams(set), {
    request,
    query: { queryKey: userKey(getListClientDocumentsQueryKey(clientId, setParams(set))) },
  });
  const readiness = useGetDocumentReadiness(clientId, setParams(set), {
    request,
    query: {
      queryKey: userKey(getGetDocumentReadinessQueryKey(clientId, setParams(set))),
      enabled: !readOnly && !section,
      staleTime: 0,
    },
  });
  const behind = useListDocumentsBehind({
    request,
    query: { queryKey: userKey(getListDocumentsBehindQueryKey()), enabled: !readOnly },
  });
  const actions = useDocumentActions({ set, clientId });
  const { busy, archiving, confirming, setConfirming, error, run } = actions;
  const bulkJob = useClientDocumentJob({ set, clientId, userId, readOnly });
  const [bulkConfirming, setBulkConfirming] = useState<
    | { action: ClientDocumentJobAction; scope: 'pack' }
    | { action: ClientDocumentJobAction; scope: 'section'; sectionId: string }
    | null
  >(null);
  const [prevSection, setPrevSection] = useState(section);
  if (prevSection !== section) {
    setPrevSection(section);
    if (bulkConfirming !== null) setBulkConfirming(null);
  }
  const [generating, setGenerating] = useState(false);
  const [unfoldedTypes, setUnfoldedTypes] = useState<ReadonlySet<string>>(new Set());

  const items = documents.data?.items ?? [];
  const behindTypes = behind.data?.items ?? [];
  const behindRows = new Map<string, BehindRow>(
    behindTypes.flatMap((type) =>
      type.clients
        .filter((client) => client.clientId === clientId)
        .map((client) => [client.documentId, { type, client }] as const)
    )
  );
  const today = todayIso();
  const existing = new Set(
    items.filter((item) => madeForNow(item, today)).map((item) => item.typeKey)
  );
  const notApplicable = new Set<string>(documents.data?.notApplicable);
  const typeKeys: readonly BuiltInDocumentTypeKey[] = documentSetTypeKeys[set];
  const lackingTypeKeys = typeKeys.filter((key) => !existing.has(key) && !notApplicable.has(key));
  const lacking = lackingTypeKeys.length;
  // A dated type can always be generated for another half-year while the client needs it.
  const dated = typeKeys.some(
    (key) => isDatedDocumentType(key) && appliesAt(key, documents.data?.currentEmployeeCount ?? 0)
  );
  const canGenerate = !readOnly && documents.isSuccess && (lacking > 0 || dated);
  const issuedPdfs = items.filter((item) => item.issued?.hasPdf).length;

  const generatedTypeKeys = items
    .filter((item) => item.draft || item.issued)
    .map((item) => item.typeKey);
  const needsRiskZonesCheck =
    !readOnly && !section && hasRiskZonesDecidedGap(readiness.data, generatedTypeKeys);
  const riskZones = useListRiskZones(clientId, {
    request,
    query: {
      queryKey: userKey(getListRiskZonesQueryKey(clientId)),
      enabled: needsRiskZonesCheck,
    },
  });
  const canDeclareNoRiskZones = Boolean(
    riskZones.data &&
    riskZones.data.state === 'undecided' &&
    riskZones.data.zones.length === 0 &&
    riskZones.data.suggestions.length === 0
  );
  const { blocking: readinessBlocking, waiting: readinessWaiting } = buildReadinessSections({
    readiness: !readOnly && !section ? readiness.data : undefined,
    clientId,
    set,
    canEditOrganization: isOwner,
    canDeclareNoRiskZones,
    generatedTypeKeys,
  });
  const hasOnPageReadiness =
    readinessBlocking.length > 0 || readinessWaiting.length > 0 || readiness.isError;
  const onlyWaiting =
    !dated &&
    lackingTypeKeys.length > 0 &&
    lackingTypeKeys.every((typeKey) => readinessWaiting.some((each) => each.typeKey === typeKey));

  function openGenerate() {
    endWayBack();
    setGenerating(true);
  }

  const generateRef = useRef<HTMLButtonElement>(null);
  useFocusRequest(focus === 'generate', {
    ready: !documents.isPending,
    anchor: () => generateRef.current,
    open: canGenerate ? openGenerate : undefined,
  });
  useFocusRequest(focus === 'missing-data', {
    ready: !documents.isPending && (readOnly || Boolean(section) || !readiness.isPending),
    field: hasOnPageReadiness ? missingDataSectionId : undefined,
    block: 'start',
  });
  useScrollToHash(!documents.isPending && (readOnly || Boolean(section) || !readiness.isPending));
  const focusedType = focus === 'generate' || focus === 'missing-data' ? undefined : focus;
  useFocusRequest(focusedType !== undefined, {
    ready: !documents.isPending,
    field: focusedType && existing.has(focusedType) ? documentRowId(focusedType) : undefined,
  });
  const pack = documents.isSuccess
    ? buildPack({
        set,
        items,
        notApplicable: documents.data.notApplicable,
        isBehind: (document) => {
          const behindRow = behindRows.get(document.id);
          return (
            behindRow !== undefined &&
            (behindRow.client.behindTemplate || behindInstructions(behindRow.client))
          );
        },
        today,
      })
    : undefined;
  const empty = pack !== undefined && isEmptyPack(pack);
  const openedSection = pack ? openSection(pack, section) : undefined;
  const bulkSummary = pack && !readOnly ? analyzePackBulk(set, pack, behindRows) : null;
  const sectionBulkSummary =
    pack && openedSection && !readOnly
      ? analyzeSectionBulk(set, pack, openedSection, behindRows)
      : null;
  const bulkRunning = bulkJob.runningJob !== null;
  const hasPrimaryBulkStep = Boolean(
    bulkSummary && (bulkSummary.actionableUpdate.length > 0 || bulkSummary.issueRows.length > 0)
  );
  const afterUnfilledSkip = Boolean(
    bulkJob.finishedJob?.action === 'issue' &&
    bulkJob.finishedJob.items.some((item) => item.reason === 'unfilled_text')
  );

  function toggleEarlier(typeKey: string) {
    setUnfoldedTypes((current) => {
      const next = new Set(current);
      if (!next.delete(typeKey)) next.add(typeKey);
      return next;
    });
  }

  function documentRow(document: ClientDocument, title: string, rowId?: string) {
    return (
      <DocumentRow
        key={document.id}
        set={set}
        clientId={clientId}
        document={document}
        number={documentNumberOf(document.typeKey)}
        title={title}
        rowId={rowId}
        readOnly={readOnly}
        behindRow={behindRows.get(document.id)}
        behindTypes={behindTypes}
        actions={actions}
      />
    );
  }

  function earlierRows({ key, earlier }: PackRow) {
    if (earlier === undefined || earlier.length === 0) return null;
    const unfolded = unfoldedTypes.has(key);
    return (
      <>
        <TableRow data-testid="document-earlier">
          <TableCell colSpan={4} className="py-1">
            <Button
              variant="ghost"
              size="sm"
              className={cn(documentNumberOf(key) !== null && 'ml-9.5')}
              data-testid="document-earlier-toggle"
              aria-expanded={unfolded}
              onClick={() => toggleEarlier(key)}
            >
              <ChevronRight aria-hidden="true" className={unfolded ? 'rotate-90' : undefined} />
              Semestrele anterioare ({earlier.length})
            </Button>
          </TableCell>
        </TableRow>
        {unfolded && earlier.map((each) => documentRow(each, datedTitle(each)))}
      </>
    );
  }

  function sectionRows(shown: PackSection) {
    return (
      <PackTable>
        {shown.rows.map((row) => (
          <Fragment key={row.document?.id ?? row.key}>
            {row.kind === 'missing' ? (
              <MissingDocumentRow row={row} />
            ) : (
              documentRow(row.document, row.title, documentRowId(row.document.typeKey))
            )}
            {earlierRows(row)}
          </Fragment>
        ))}
      </PackTable>
    );
  }

  const generateLabel =
    items.length === 0
      ? 'Generează documentația'
      : lacking > 0
        ? 'Generează documentele lipsă'
        : 'Generează pentru alt semestru';
  const generateButton = canGenerate && (
    <Button
      ref={generateRef}
      variant={!empty && (hasPrimaryBulkStep || bulkRunning) ? 'secondary' : 'default'}
      data-testid="documents-generate"
      size={empty ? 'lg' : 'default'}
      disabled={bulkRunning}
      className={cn(empty && 'max-sm:h-12 max-sm:w-full')}
      onClick={openGenerate}
    >
      <Sparkles aria-hidden="true" />
      {generateLabel}
    </Button>
  );
  const packActions = (items.length > 0 || (canGenerate && !empty)) && (
    <>
      {items.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="secondary"
              data-testid="documents-archive"
              disabled={archiving || bulkRunning}
            >
              <Download aria-hidden="true" />
              {archiving ? 'Se pregătește arhiva…' : 'Descarcă documentația'}
              <ChevronDown aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-80">
            <DropdownMenuItem
              data-testid="documents-archive-docx"
              className="grid gap-0.5"
              onSelect={() => void actions.downloadArchive('docx')}
            >
              <span>Arhivă cu fișierele Word</span>
              <span className="text-xs text-muted-foreground">
                Documentele emise și ciornele celor neemise încă
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              data-testid="documents-archive-pdf"
              className="grid gap-0.5"
              disabled={issuedPdfs === 0 && planCount === 0}
              onSelect={() => void actions.downloadArchive('pdf')}
            >
              <span>Arhivă cu PDF-urile</span>
              <span className="text-xs text-muted-foreground">
                {planCount > 0
                  ? 'Documentele emise și planurile de evacuare'
                  : issuedPdfs === 0
                    ? 'Niciun document emis încă'
                    : `Doar documentele emise: ${issuedPdfs} din ${items.length}`}
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {!empty && generateButton}
    </>
  );
  const actionError =
    typeof error === 'string' ? (
      <Notice variant="destructive" data-testid="documents-error">
        {error}
      </Notice>
    ) : (
      error && (
        <div data-testid="documents-refused" className="grid gap-4">
          <Notice variant="destructive" data-testid="documents-error">
            {`Nu am putut genera din nou „${numberedTitle(error.document.typeKey, error.document.title)}”. Completează mai întâi:`}
          </Notice>
          <DocumentMissingRows
            clientId={clientId}
            userId={userId}
            typeKey={error.document.typeKey as BuiltInDocumentTypeKey}
            missing={error.missing}
            testId="documents-missing"
          />
        </div>
      )
    );
  const notices =
    actionError || bulkJob.startError || bulkJob.finishedJob ? (
      <>
        {actionError}
        {bulkJob.startError && (
          <Notice variant="destructive" data-testid="pack-bulk-error">
            {bulkJob.startError}
          </Notice>
        )}
        {bulkJob.finishedJob && !bulkRunning && (
          <BulkResultNotice
            set={set}
            clientId={clientId}
            userId={userId}
            job={bulkJob.finishedJob}
            onDismiss={bulkJob.dismissFinished}
          />
        )}
      </>
    ) : undefined;
  const packSteps =
    !readOnly && bulkSummary ? (
      <PackBulkSteps
        set={set}
        clientId={clientId}
        summary={bulkSummary}
        runningJob={bulkJob.runningJob}
        afterUnfilledSkip={afterUnfilledSkip}
        onStart={(action) => {
          bulkJob.clearStartError();
          setBulkConfirming({ action, scope: 'pack' });
        }}
      />
    ) : undefined;
  const sectionBulkActions =
    !readOnly && openedSection && sectionBulkSummary ? (
      <SectionBulkActions
        summary={sectionBulkSummary}
        running={bulkRunning}
        onStart={(action) => {
          bulkJob.clearStartError();
          setBulkConfirming({ action, scope: 'section', sectionId: openedSection.id });
        }}
      />
    ) : undefined;
  const sectionBulkProgress =
    !readOnly && bulkJob.runningJob ? (
      <BulkJobProgress job={bulkJob.runningJob} className="border-t" />
    ) : undefined;

  const activeConfirm =
    bulkConfirming &&
    (bulkConfirming.scope === 'pack' || bulkConfirming.sectionId === openedSection?.id)
      ? bulkConfirming
      : null;
  const confirmTargetSummary =
    activeConfirm?.scope === 'section' ? sectionBulkSummary : bulkSummary;
  const confirmTargetIds =
    activeConfirm && confirmTargetSummary
      ? (activeConfirm.action === 'update'
          ? confirmTargetSummary.actionableUpdate
          : confirmTargetSummary.actionableIssue
        ).map((row) => row.document.id)
      : [];
  const visibleConfirm = activeConfirm && confirmTargetIds.length > 0 ? activeConfirm : null;
  const confirmSectionTitle =
    visibleConfirm?.scope === 'section' ? openedSection?.title : undefined;

  async function confirmBulk(action: ClientDocumentJobAction) {
    if (!visibleConfirm) {
      setBulkConfirming(null);
      return;
    }
    const targetSummary = visibleConfirm.scope === 'section' ? sectionBulkSummary : bulkSummary;
    const documentIds = targetSummary
      ? (action === 'update' ? targetSummary.actionableUpdate : targetSummary.actionableIssue).map(
          (row) => row.document.id
        )
      : [];
    if (documentIds.length === 0) {
      setBulkConfirming(null);
      return;
    }
    const sectionId = visibleConfirm.scope === 'section' ? visibleConfirm.sectionId : undefined;
    await bulkJob.start(action, {
      documentIds,
      ...(sectionId ? { sectionId } : {}),
    });
    setBulkConfirming(null);
  }

  return (
    <div data-testid="documents-card" className="grid gap-8">
      {!readOnly && !section && (
        <DocumentReadinessCard
          set={set}
          clientId={clientId}
          userId={userId}
          blocking={readinessBlocking}
          waiting={readinessWaiting}
          onlyWaiting={onlyWaiting}
          isError={readiness.isError}
          isFetching={readiness.isFetching}
          error={readiness.error}
          onRetry={() => void readiness.refetch()}
        />
      )}
      <div className={cn(whiteBlock, 'flex flex-col overflow-clip')}>
        {packTop}
        {empty && planCount > 0 && (
          <div className="px-4 pt-4 sm:px-6">
            <Button
              variant="secondary"
              disabled={archiving}
              onClick={() => void actions.downloadArchive('pdf')}
            >
              <Download />
              Descarcă arhiva PDF
            </Button>
          </div>
        )}
        {pack ? (
          <PackLayout
            set={set}
            clientId={clientId}
            pack={pack}
            sectionId={section}
            readOnly={readOnly}
            actions={packActions || undefined}
            steps={packSteps}
            sectionActions={sectionBulkActions}
            sectionProgress={sectionBulkProgress}
            generate={empty ? generateButton : undefined}
            notices={notices}
          >
            {sectionRows}
          </PackLayout>
        ) : (
          <div className="px-4 py-6 sm:px-6">
            {documents.isError ? (
              <LoadFailed
                error={documents.error}
                busy={documents.isFetching}
                onRetry={() => void documents.refetch()}
              >
                Nu am putut încărca documentele.
              </LoadFailed>
            ) : (
              <Skeleton className="h-40 w-full" />
            )}
          </div>
        )}
      </div>
      <GenerateDocumentsDialog
        set={set}
        clientId={clientId}
        userId={userId}
        open={generating}
        lastGeneration={documents.data?.lastGeneration ?? null}
        generatedTypeKeys={generatedTypeKeys}
        lackingTypeKeys={lackingTypeKeys}
        notApplicable={documents.data?.notApplicable ?? []}
        onClose={() => setGenerating(false)}
      />
      {confirming && (
        <DocumentConfirmDialog
          confirming={confirming}
          busy={busy}
          onConfirm={() => run(confirming)}
          onClose={() => setConfirming(null)}
        />
      )}
      {confirmTargetSummary && (
        <BulkConfirmDialog
          action={visibleConfirm?.action ?? null}
          set={set}
          summary={confirmTargetSummary}
          sectionTitle={confirmSectionTitle}
          starting={bulkJob.starting}
          onCancel={() => setBulkConfirming(null)}
          onConfirm={(action) => void confirmBulk(action)}
        />
      )}
    </div>
  );
}
