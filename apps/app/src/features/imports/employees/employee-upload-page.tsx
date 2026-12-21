import { countOf, importLimits, importStartCredits } from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Progress } from '@ssm-usor/ui/components/progress';
import { cn } from '@ssm-usor/ui/lib/utils';
import { useNavigate } from '@tanstack/react-router';
import { BriefcaseBusiness, Camera, FileText, Plus, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { keepOpener } from '@/app/opener';
import { HelpLink } from '@/components/help-link';
import { Masked } from '@/components/replay';
import { useJobPositionOptions } from '@/features/job-positions/use-job-position-options';
import { useEmployeesBlocked } from '@/features/subscription/employees-over-step';
import { EmployeesOverStepNotice } from '@/features/subscription/employees-over-step-notice';

import { formatFileSize, photosLabel } from '../import-format';
import { LocalPhotoView, PhotoPreviewDialog, type PreviewPhoto } from '../photo-preview-dialog';
import { UploadPage } from '../upload-page';
import { LocalThumb, SetAsideList, type SetAsideReasons, UploadDropZone } from '../upload-parts';
import { isPhoto, removeFiles, type SelectedFile, type Selection } from '../upload-selection';
import { useUploadForm } from '../use-upload-form';
import { type FoundBatch, foundIn, foundOn, foundSheetPages, useFoundSheets } from './found-sheets';
import { FoundSheetView, FoundStrip, FoundThumb } from './found-strip';

const limits = importLimits.employees;
const formats = ['JPG', 'PNG', 'HEIC', 'PDF scanat'];
const shownThumbs = 15;
// Far below the caps the meters only repeat the count and size the card already shows.
const metersFrom = 0.8;

const setAsideReasons: SetAsideReasons = {
  unsupported: 'nu e o fotografie sau o scanare',
  too_large: 'are peste 25 MB, cât primim pentru un fișier. Împarte-l în fișiere mai mici',
  empty: 'fișierul e gol',
  name_too_long: 'numele are peste 255 de caractere',
};

const gigabytes = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 1 });
const sizeLabel = (bytes: number) =>
  bytes >= 1024 ** 3 ? `${gigabytes.format(bytes / 1024 ** 3)} GB` : formatFileSize(bytes);

const pagesAndPhotos = (count: number) =>
  count === 1 ? 'o fotografie sau pagină' : countOf(count, '', 'fotografii și pagini');

const listJoin = (parts: string[]) =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')} și ${parts.at(-1)}` : (parts[0] ?? '');

type EmployeeUploadClient = { id: string; legalName: string };

export function EmployeeUploadPage({
  client,
  withFound,
}: {
  client: EmployeeUploadClient;
  withFound: boolean;
}) {
  const navigate = useNavigate();
  const onImportDocumentation = () =>
    void navigate({
      to: '/clienti/$clientId/import',
      params: { clientId: client.id },
      replace: true,
      state: keepOpener,
    });
  const employeesBlocked = useEmployeesBlocked();
  const [added, setAdded] = useState<string[] | null>(withFound ? null : []);
  const [noPostsDismissed, setNoPostsDismissed] = useState(false);
  const found = useFoundSheets(client.id);
  const positions = useJobPositionOptions(client.id);
  const batches = found.data?.items ?? [];
  // `null` until the list arrives, when opening with found sheets takes every batch.
  const addedIds = added ?? batches.flatMap((batch) => batch.sheets.map((sheet) => sheet.id));
  const addedSheets = batches.flatMap((batch) =>
    batch.sheets
      .filter((sheet) => addedIds.includes(sheet.id))
      .map((sheet) => ({ ...sheet, pages: foundSheetPages(sheet) }))
  );
  const isPdf = (file: { mimeType: string }) => file.mimeType === 'application/pdf';
  const addedPdfs = addedSheets.filter(isPdf);
  const readOf = (chosen: Selection) => ({
    photos: chosen.files.filter(isPhoto).length + addedSheets.length - addedPdfs.length,
    pdfPages: [...chosen.files.filter(isPdf), ...addedPdfs].reduce(
      (total, file) => total + file.pages,
      0
    ),
  });
  const form = useUploadForm({
    kind: 'employees',
    clientId: client.id,
    onStarted: (importId) =>
      void navigate({
        to: '/clienti/$clientId/angajati/import/$importId',
        params: { clientId: client.id, importId },
        replace: true,
        state: keepOpener,
      }),
    leaveWhileBusy: 'Fotografiile încă se încarcă. Dacă pleci acum, renunți la import. Pleci?',
    creditsNeeded: (chosen) => importStartCredits('employees', readOf(chosen)),
    addedSheets,
  });
  const { selection, totals, over, opening, choosing } = form;
  const bytesLabel = `${totals.estimated ? 'cam ' : ''}${sizeLabel(totals.bytes)}`;
  const noPosts = positions.isSuccess && (positions.data?.items ?? []).length === 0;
  const pdfs = selection.files.filter(isPdf).length + addedPdfs.length;
  const nearLimits =
    totals.pages >= metersFrom * limits.scannedPages ||
    totals.bytes >= metersFrom * limits.totalBytes;

  const fromFound = batches
    .map((batch) => ({
      batch,
      sheets: batch.sheets.filter((sheet) => addedIds.includes(sheet.id)),
    }))
    .filter((each) => each.sheets.length > 0);
  const offered = batches.filter((batch) =>
    batch.sheets.some((sheet) => !addedIds.includes(sheet.id))
  );

  return (
    <UploadPage
      kind="employees"
      clientId={client.id}
      title="Lucrători din fișe"
      subtitle={<Masked>{client.legalName}</Masked>}
      form={form}
      reading={{ ...readOf(selection), pdfs }}
      note={
        <Notice variant="info" title="AI poate citi greșit scrisul de mână.">
          Compari fișele cu fotografiile și alegi ce preiei.
        </Notice>
      }
    >
      {employeesBlocked && <EmployeesOverStepNotice context="employeeImport" />}
      {choosing && noPosts && !noPostsDismissed && (
        <Notice
          variant="warning"
          icon={<BriefcaseBusiness aria-hidden="true" />}
          title="Clientul nu are încă posturi de lucru"
          data-testid="employee-upload-no-posts"
        >
          <p>
            Fiecare lucrător intră pe un post al clientului. Îți recomandăm să imporți întâi
            documentația clientului: aduce posturile, iar lucrătorii din fișe intră direct pe ele.
            Dacă mergi mai departe acum, adaugi posturile pe parcurs, câte unul pentru fiecare post
            scris pe fișe.
          </p>
          <span className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={onImportDocumentation}>
              Importă documentația clientului
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="bg-card"
              onClick={() => setNoPostsDismissed(true)}
            >
              Continuă fără posturi
            </Button>
          </span>
        </Notice>
      )}
      {choosing &&
        offered.map((batch) => (
          <FoundOffer
            key={batch.importId}
            clientId={client.id}
            batch={batch}
            addedIds={addedIds}
            onAdd={(ids) => {
              form.forgetShort();
              setAdded([...addedIds, ...ids]);
            }}
          />
        ))}
      {choosing && (
        <UploadDropZone
          drop={form.drop}
          selected={totals.count > 0}
          opening={opening}
          icon={<Camera className="size-6 text-muted-foreground" aria-hidden="true" />}
          prompt="Trage aici fotografiile fișelor"
          openingText="Deschidem fotografiile…"
          chooseFilesLabel="Alege fotografii"
          formats={formats}
          limit={`${limits.scannedPages} de fotografii și pagini · 1 GB`}
          accept="image/jpeg,image/png,image/heic,image/heif,application/pdf,.heic,.heif,.zip"
          testIds={{
            zone: 'employee-upload-drop',
            filesInput: 'employee-upload-files-input',
            folderInput: 'employee-upload-folder-input',
          }}
          onPicked={(picked) => void form.add(picked)}
        />
      )}
      {form.unreadable && (
        <Notice variant="warning" data-testid="employee-upload-unreadable">
          Nu am putut deschide fișierele alese. Încearcă din nou sau alege-le cu „Alege fotografii”
          ori „Alege un folder”.
        </Notice>
      )}
      {[...selection.largeZips, ...selection.brokenZips, ...selection.archives].map((name) => (
        <Notice key={name} variant="warning" data-testid="employee-upload-zip">
          <strong className="font-semibold">
            <Masked>{name}</Masked>
          </strong>{' '}
          nu se poate deschide aici. Dezarhivează-l și trage folderul aici, sau împarte fotografiile
          în mai multe importuri.
        </Notice>
      ))}
      {over && (
        <Notice
          variant="destructive"
          title="Sunt prea multe pentru un singur import"
          data-testid="employee-upload-over"
        >
          Ai ales {pagesAndPhotos(totals.pages)}, cu {bytesLabel} în total. Într-un import intră cel
          mult {limits.scannedPages} și 1 GB. Scoate o parte și păstreaz-o pentru un import următor,
          cu toate fotografiile unei persoane în același import. Importul următor completează
          lucrătorii creați de acesta.
        </Notice>
      )}
      {totals.count > 0 && (
        <ChosenPhotos
          files={selection.files}
          found={fromFound}
          clientId={client.id}
          pages={totals.pages}
          onlyPhotos={pdfs === 0}
          bytes={bytesLabel}
          removable={choosing}
          onRemoveFile={(key) => {
            form.forgetShort();
            form.setChosen((current) => removeFiles(current, [key]));
          }}
          onRemoveFound={(id) => {
            form.forgetShort();
            setAdded(addedIds.filter((each) => each !== id));
          }}
          onClear={() => {
            form.forgetShort();
            form.setChosen((current) => ({ ...current, files: [] }));
            setAdded([]);
          }}
        />
      )}
      <SetAsideList
        setAside={selection.setAside}
        systemFiles={selection.systemFiles}
        reasons={setAsideReasons}
        title="Puse deoparte, nu le citim"
      />
      {nearLimits && (
        <div className="flex min-w-[min(100%,18rem)] flex-1 items-center gap-3">
          <div
            className="grid flex-1 gap-4 sm:grid-cols-2"
            aria-label="Cât intră într-un import"
            data-testid="employee-upload-limits"
          >
            <Meter
              value={totals.pages}
              max={limits.scannedPages}
              label={`${totals.pages}`}
              of={`din ${limits.scannedPages} de fotografii și pagini`}
            />
            <Meter value={totals.bytes} max={limits.totalBytes} label={bytesLabel} of="din 1 GB" />
          </div>
          <HelpLink topic="import.limite" label="Ajutor: cât intră într-un import" />
        </div>
      )}
    </UploadPage>
  );
}
function Meter({
  value,
  max,
  label,
  of,
}: {
  value: number;
  max: number;
  label: string;
  of: string;
}) {
  const over = value > max;
  return (
    <span className="grid gap-1.5" data-over={over || undefined}>
      <span className="text-[13px]">
        <b className="font-semibold tabular-nums">{label}</b>{' '}
        <span className={over ? 'text-destructive' : 'text-muted-foreground'}>{of}</span>
      </span>
      <Progress
        value={Math.min(100, (value / max) * 100)}
        aria-hidden="true"
        className={cn('h-1.5', over && '[&>*]:bg-destructive')}
      />
    </span>
  );
}

function FoundOffer({
  clientId,
  batch,
  addedIds,
  onAdd,
}: {
  clientId: string;
  batch: FoundBatch;
  addedIds: string[];
  onAdd: (ids: string[]) => void;
}) {
  const sheets = batch.sheets.filter((sheet) => !addedIds.includes(sheet.id));
  const where = foundIn(batch.sheets);
  return (
    <section
      aria-labelledby={`found-${batch.importId}`}
      data-testid="employee-upload-found"
      className="grid items-center gap-4 rounded-lg border bg-card px-3.5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
    >
      <FoundStrip clientId={clientId} sheets={sheets} />
      <span className="grid min-w-0 gap-0.5">
        <span id={`found-${batch.importId}`} className="text-sm font-semibold">
          Din documentația importată pe {foundOn(batch)}
        </span>
        <span className="text-[13px] text-muted-foreground">
          {photosLabel(sheets.length)} de fișe de instruire
          {where && (
            <>
              , găsite în <Masked>{where}</Masked>
            </>
          )}
        </span>
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="employee-upload-found-add"
        onClick={() => onAdd(sheets.map((sheet) => sheet.id))}
      >
        <Plus aria-hidden="true" />
        Adaugă-le
      </Button>
    </section>
  );
}

function ChosenPhotos({
  files,
  found,
  clientId,
  pages,
  onlyPhotos,
  bytes,
  removable,
  onRemoveFile,
  onRemoveFound,
  onClear,
}: {
  files: SelectedFile[];
  found: { batch: FoundBatch; sheets: FoundBatch['sheets'] }[];
  clientId: string;
  pages: number;
  onlyPhotos: boolean;
  bytes: string;
  removable: boolean;
  onRemoveFile: (key: string) => void;
  onRemoveFound: (sheetId: string) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const shown = expanded ? files : files.slice(0, shownThumbs);
  const foundSheets = found.flatMap(({ batch, sheets }) =>
    sheets.map((sheet) => ({ batch, sheet }))
  );
  const photos: PreviewPhoto[] = [
    ...foundSheets.map(({ batch, sheet }) => ({
      key: foundKey(sheet.id),
      name: sheet.fileName,
      detail: `Din documentația importată pe ${foundOn(batch)}`,
      view: <FoundSheetView clientId={clientId} sheet={sheet} />,
    })),
    ...files.map((file) => ({
      key: file.key,
      name: file.name,
      detail: localDetail(file),
      view: <LocalPhotoView file={file} />,
    })),
  ];
  const remove = (key: string) =>
    key.startsWith(foundPrefix) ? onRemoveFound(key.slice(foundPrefix.length)) : onRemoveFile(key);
  const sources = [
    ...(files.length > 0 ? [`${files.length} alese de tine`] : []),
    ...found.map(
      ({ batch, sheets }) =>
        `${sheets.length} din ${foundIn(batch.sheets) ?? `documentația din ${foundOn(batch)}`}`
    ),
  ];
  return (
    <section
      aria-labelledby="employee-upload-chosen"
      data-testid="employee-upload-chosen"
      className="grid min-w-0 gap-3 text-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold @4xl:hidden">
          {onlyPhotos ? 'Fotografiile alese' : 'Fișierele alese'}
        </h2>
        <span id="employee-upload-chosen" className="sr-only">
          {onlyPhotos
            ? `${pages === 1 ? 'O fotografie' : photosLabel(pages)} de citit`
            : `${pagesAndPhotos(pages)} de citit`}
        </span>
        <span className="hidden tabular-nums @4xl:block">
          {pages} din {limits.scannedPages} de fotografii și pagini · {bytes} din 1 GB
        </span>
        {removable && (
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 underline underline-offset-2"
            onClick={onClear}
          >
            Scoate toate
          </Button>
        )}
      </div>
      {sources.length > 1 && (
        <p className="text-[13px] text-muted-foreground">{listJoin(sources)}</p>
      )}
      <div className="min-w-0 rounded-lg border bg-card">
        <ul
          className="grid max-h-[34rem] grid-cols-7 gap-1.5 overflow-y-auto p-3 @max-[20rem]:grid-cols-5 @4xl:grid-cols-5 @4xl:gap-3 @4xl:p-4"
          aria-label="Fotografiile alese"
        >
          {foundSheets.map(({ sheet }, index) => (
            <ChosenThumb
              key={sheet.id}
              name={sheet.fileName}
              number={index + 1}
              removable={removable}
              onOpen={() => setPreviewing(foundKey(sheet.id))}
              onRemove={() => onRemoveFound(sheet.id)}
            >
              <FoundThumb clientId={clientId} sheet={sheet} />
            </ChosenThumb>
          ))}
          {shown.map((file, index) => (
            <ChosenThumb
              key={file.key}
              name={file.name}
              number={foundSheets.length + index + 1}
              removable={removable}
              onOpen={() => setPreviewing(file.key)}
              onRemove={() => onRemoveFile(file.key)}
            >
              {file.mimeType === 'application/pdf' ? (
                <span className="grid size-full place-items-center rounded-sm bg-secondary">
                  <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                </span>
              ) : (
                <LocalThumb file={file} className="size-full rounded-sm object-contain" />
              )}
            </ChosenThumb>
          ))}
          {files.length > shownThumbs && !expanded && (
            <li className="grid min-w-0 justify-items-center gap-1">
              <Button
                type="button"
                variant="outline"
                className="h-full w-full flex-col gap-0 px-0 text-[11px]"
                aria-label="Arată toate"
                onClick={() => setExpanded(true)}
              >
                <span className="tabular-nums">{files.length - shownThumbs}</span>
                <span className="text-muted-foreground">încă</span>
              </Button>
            </li>
          )}
        </ul>
        <div className="flex flex-wrap justify-between gap-1 border-t p-3 text-[13px] text-muted-foreground tabular-nums @4xl:hidden">
          <span>
            {pages} din {limits.scannedPages} de pagini și fotografii
          </span>
          <span>{bytes} din 1 GB</span>
        </div>
      </div>
      <PhotoPreviewDialog
        photos={photos}
        current={previewing}
        onCurrent={setPreviewing}
        onClose={() => setPreviewing(null)}
        onRemove={removable ? remove : undefined}
      />
    </section>
  );
}

const foundPrefix = 'found:';
const foundKey = (sheetId: string) => `${foundPrefix}${sheetId}`;

function localDetail(file: SelectedFile) {
  const folder = file.path.slice(0, -file.name.length - 1);
  return [folder && `Din ${folder}`, formatFileSize(file.size)].filter(Boolean).join(' · ');
}

function ChosenThumb({
  name,
  number,
  removable,
  onOpen,
  onRemove,
  children,
}: {
  name: string;
  number: number;
  removable: boolean;
  onOpen: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li className="grid min-w-0 justify-items-center gap-1" data-testid="employee-upload-thumb">
      <span className="group relative w-full">
        <button
          type="button"
          aria-label={`Deschide ${name}`}
          title={name}
          onClick={onOpen}
          className="grid w-full grid-cols-1 overflow-clip rounded-md border outline-none hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span className="block aspect-[3/4] min-w-0 overflow-clip @4xl:aspect-square [&>*]:size-full [&>img]:object-contain">
            {children}
          </span>
          <span className="bg-card py-1 text-[11px] tabular-nums @4xl:absolute @4xl:bottom-1.5 @4xl:left-1.5 @4xl:rounded @4xl:px-2 @4xl:shadow-sm">
            {number}
          </span>
        </button>
        {removable && (
          <button
            type="button"
            aria-label={`Scoate ${name}`}
            onClick={onRemove}
            className="absolute -top-1.5 -right-1.5 hidden @4xl:grid size-6 place-items-center rounded-full border bg-card text-muted-foreground opacity-0 shadow-sm outline-none transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 before:absolute before:-inset-1.5 before:content-[''] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none pointer-coarse:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        )}
      </span>
    </li>
  );
}
