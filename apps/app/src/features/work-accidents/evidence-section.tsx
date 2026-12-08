import { useFileLink } from '@ssm-usor/api-http/file-link';
import { maxWorkAccidentEvidenceBytes } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@ssm-usor/ui/components/dropdown-menu';
import { Input } from '@ssm-usor/ui/components/input';
import { Notice } from '@ssm-usor/ui/components/notice';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ssm-usor/ui/components/table';
import { Textarea } from '@ssm-usor/ui/components/textarea';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Download, MoreHorizontal, Upload } from 'lucide-react';
import { useState } from 'react';

import {
  deleteWorkAccidentEvidence,
  downloadWorkAccidentEvidence,
  getDownloadWorkAccidentEvidenceQueryKey,
  replaceWorkAccidentEvidence,
  uploadWorkAccidentEvidence,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { replayMask } from '@/app/observability/replay-masking';
import { useHoldOpen } from '@/components/close-guard';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CellNote } from '@/components/data-table/cell-note';
import { FileLinkButton } from '@/components/file-link-button';
import { FormDialog } from '@/components/form-dialog';
import { Field } from '@/components/form-field';
import { SectionCard } from '@/components/section-card';
import { clientFileAccept } from '@/features/client-files/client-file-format';
import { formatRoDateOf } from '@/lib/dates';

import { replacedEvidenceIds } from './evidence-files';
import type { AccidentCase } from './steps/step-parts';
import { caseFailure, useCaseActions } from './use-case-actions';

type Evidence = AccidentCase['files'][number];

function EvidenceState({ file, replaced }: { file: Evidence; replaced: boolean }) {
  if (file.state === 'pending') {
    return (
      <>
        Neterminat
        <CellNote>Încărcarea nu s-a încheiat. Șterge-l și încarcă-l din nou.</CellNote>
      </>
    );
  }
  if (file.state === 'deleting') return <>Se șterge</>;
  if (file.lockedAt) {
    return (
      <>
        Trimis
        <CellNote>{replaced ? 'Înlocuit de o versiune nouă' : 'Nu se mai poate șterge'}</CellNote>
      </>
    );
  }
  return <>{replaced ? 'Înlocuit' : 'Încărcat'}</>;
}

export function EvidenceDownload({ accident, file }: { accident: AccidentCase; file: Evidence }) {
  const { request, key } = useApi();
  const link = useFileLink({
    queryKey: key(getDownloadWorkAccidentEvidenceQueryKey(accident.clientId, accident.id, file.id)),
    load: async (signal) => ({
      ...(await downloadWorkAccidentEvidence(accident.clientId, accident.id, file.id, {
        ...request,
        signal,
      })),
      fileName: file.fileName,
    }),
    apiRequest: request,
    disposition: 'attachment',
  });
  return (
    <FileLinkButton
      link={link}
      size="sm"
      variant="secondary"
      data-testid="work-accident-evidence-download"
      aria-label={`Descarcă ${file.fileName}`}
      {...replayMask}
    >
      <Download aria-hidden="true" />
      Descarcă
    </FileLinkButton>
  );
}

type UploadRequest = { replaces: Evidence | null };

export function EvidenceSection({
  accident,
  readOnly,
}: {
  accident: AccidentCase;
  readOnly: boolean;
}) {
  const [uploading, setUploading] = useState<UploadRequest | null>(null);
  const [deleting, setDeleting] = useState<Evidence | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { request } = useApi();
  const actions = useCaseActions(accident);
  const files = accident.files;
  const replacedIds = replacedEvidenceIds(files);

  return (
    <SectionCard
      title="Probe"
      data-testid="work-accident-evidence"
      action={
        !readOnly && (
          <Button
            variant="secondary"
            size="sm"
            data-testid="work-accident-evidence-upload"
            onClick={() => setUploading({ replaces: null })}
          >
            <Upload aria-hidden="true" />
            Încarcă un fișier
          </Button>
        )
      }
    >
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="work-accident-evidence-empty">
          Fotografiile, schița, copiile actelor și certificatele medicale se încarcă aici.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-full min-w-56">Fișierul</TableHead>
              <TableHead>Încărcat</TableHead>
              <TableHead className="min-w-40">Stare</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Acțiuni</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {files.map((file) => {
              const replaced = files.find(({ id }) => id === file.replacesId);
              const replacedByNewer = replacedIds.has(file.id);
              const canReplace = file.state === 'ready' && !replacedByNewer;
              const canDelete = file.lockedAt === null;
              return (
                <TableRow
                  key={file.id}
                  data-testid="work-accident-evidence-row"
                  data-state={file.state}
                >
                  <TableCell className="whitespace-normal">
                    <span {...replayMask}>
                      <span className="wrap-anywhere">{file.fileName}</span>
                      <CellNote>{file.explanation}</CellNote>
                      {replaced && <CellNote>Versiune nouă pentru {replaced.fileName}</CellNote>}
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums">{formatRoDateOf(file.createdAt)}</TableCell>
                  <TableCell
                    className="whitespace-normal"
                    data-testid="work-accident-evidence-state"
                  >
                    <EvidenceState file={file} replaced={replacedByNewer} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {file.state === 'ready' && (
                        <EvidenceDownload accident={accident} file={file} />
                      )}
                      {!readOnly && (canReplace || canDelete) && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              data-testid="work-accident-evidence-actions"
                              aria-label={`Acțiuni pentru ${file.fileName}`}
                              {...replayMask}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {canReplace && (
                              <DropdownMenuItem
                                data-testid="work-accident-evidence-replace"
                                onSelect={() => setUploading({ replaces: file })}
                              >
                                Încarcă o versiune nouă
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              data-testid="work-accident-evidence-delete"
                              variant="destructive"
                              disabled={!canDelete}
                              onSelect={() => {
                                setDeleteError(null);
                                setDeleting(file);
                              }}
                            >
                              Șterge
                              {!canDelete && (
                                <span className="text-xs text-muted-foreground">
                                  trimis, se păstrează
                                </span>
                              )}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <FormDialog open={uploading !== null} onClose={() => setUploading(null)}>
        {uploading && (
          <UploadForm
            accident={accident}
            replaces={uploading.replaces}
            onClose={() => setUploading(null)}
          />
        )}
      </FormDialog>
      <ConfirmDialog
        open={deleting !== null}
        testId="work-accident-evidence-delete"
        title="Ștergi fișierul?"
        confirmLabel="Șterge"
        pendingLabel="Se șterge…"
        error={deleteError}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await deleteWorkAccidentEvidence(accident.clientId, accident.id, deleting.id, request);
            await actions.refresh();
            toast.success('Fișierul a fost șters.');
            setDeleting(null);
          } catch (cause) {
            setDeleteError(caseFailure(cause, 'Nu am putut șterge fișierul. Încearcă din nou.'));
          }
        }}
      >
        <span {...replayMask}>{deleting?.fileName}</span> dispare din dosar.
      </ConfirmDialog>
    </SectionCard>
  );
}

type UploadErrors = { file?: string; explanation?: string; server?: string };

const fieldError = (message: string | undefined) =>
  message ? { type: 'manual' as const, message } : undefined;

function UploadForm({
  accident,
  replaces,
  onClose,
}: {
  accident: AccidentCase;
  replaces: Evidence | null;
  onClose: () => void;
}) {
  const { request } = useApi();
  const actions = useCaseActions(accident);
  const [file, setFile] = useState<File | null>(null);
  const [explanation, setExplanation] = useState(replaces?.explanation ?? '');
  const [errors, setErrors] = useState<UploadErrors>({});
  const [busy, setBusy] = useState(false);
  useHoldOpen(busy);

  async function submit() {
    const found: UploadErrors = {
      file: !file
        ? 'Alege fișierul.'
        : file.size > maxWorkAccidentEvidenceBytes
          ? 'Fișierul are peste 25 MB.'
          : undefined,
      explanation: explanation.trim() ? undefined : 'Scrie ce arată fișierul.',
    };
    if (!file || found.file || found.explanation) {
      setErrors(found);
      document.getElementById(found.file ? 'evidence-file' : 'evidence-explanation')?.focus();
      return;
    }
    setBusy(true);
    setErrors({});
    const params = { fileName: file.name, explanation: explanation.trim() };
    try {
      if (replaces) {
        await replaceWorkAccidentEvidence(
          accident.clientId,
          accident.id,
          replaces.id,
          file,
          params,
          request
        );
      } else {
        await uploadWorkAccidentEvidence(accident.clientId, accident.id, file, params, request);
      }
      await actions.refresh();
      toast.success('Fișierul a fost încărcat.');
      onClose();
    } catch (cause) {
      setErrors({ server: caseFailure(cause, 'Nu am putut încărca fișierul. Încearcă din nou.') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="work-accident-evidence-dialog"
      className="sm:max-w-lg"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        aria-busy={busy}
        noValidate
      >
        <DialogHeader>
          <DialogTitle>{replaces ? 'Încarcă o versiune nouă' : 'Încarcă un fișier'}</DialogTitle>
          {replaces && <DialogDescription {...replayMask}>{replaces.fileName}</DialogDescription>}
        </DialogHeader>
        <DialogBody className="mt-5 grid gap-5">
          <Field
            id="evidence-file"
            label="Fișierul"
            mark="required"
            error={fieldError(errors.file)}
          >
            <Input
              id="evidence-file"
              data-testid="work-accident-evidence-file"
              type="file"
              accept={clientFileAccept}
              disabled={busy}
              aria-invalid={Boolean(errors.file)}
              aria-describedby={errors.file ? 'evidence-file-error' : undefined}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Field>
          <Field
            id="evidence-explanation"
            label="Ce arată"
            mark="required"
            error={fieldError(errors.explanation)}
          >
            <Textarea
              id="evidence-explanation"
              data-testid="work-accident-evidence-explanation"
              rows={3}
              disabled={busy}
              aria-invalid={Boolean(errors.explanation)}
              aria-describedby={errors.explanation ? 'evidence-explanation-error' : undefined}
              value={explanation}
              onChange={(event) => setExplanation(event.target.value)}
            />
          </Field>
        </DialogBody>
        {errors.server && (
          <Notice variant="destructive" data-testid="work-accident-evidence-error" className="mt-4">
            {errors.server}
          </Notice>
        )}
        <DialogFooter className="mt-6">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Renunță
          </Button>
          <Button type="submit" data-testid="work-accident-evidence-save" disabled={busy}>
            {busy ? 'Se încarcă…' : 'Încarcă'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
