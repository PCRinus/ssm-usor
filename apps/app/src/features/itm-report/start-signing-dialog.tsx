import {
  type ItmReport,
  type ItmReportSignerSlot,
  itmReportSignerSlotLabels,
  type ItmReportSigningProposal,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@ssm-usor/ui/components/dialog';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Skeleton } from '@ssm-usor/ui/components/skeleton';
import { toast } from '@ssm-usor/ui/lib/toast';
import { Link } from '@tanstack/react-router';
import { FileDown, PenLine } from 'lucide-react';
import { useState } from 'react';

import { useHoldOpen } from '@/components/close-guard';
import { FormDialog } from '@/components/form-dialog';
import { LoadFailed } from '@/components/load-failed';
import { maskPeople } from '@/components/mask-people';
import { Masked } from '@/components/replay';
import { Segmented } from '@/components/segmented';

import { useItmReportSigningProposals, useStartItmReportSigning } from './api';
import { reportFailure } from './failures';
import { joined } from './signing-state';

type Place = 'app' | 'paper';

const placeOptions = [
  { value: 'app', label: 'În aplicație' },
  { value: 'paper', label: 'Pe hârtie' },
] as const;

export function StartSigningDialog({
  report,
  open,
  onClose,
  onPaperDownload,
}: {
  report: ItmReport;
  open: boolean;
  onClose: () => void;
  onPaperDownload: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose}>
      {open && (
        <StartSigningForm report={report} onClose={onClose} onPaperDownload={onPaperDownload} />
      )}
    </FormDialog>
  );
}

function StartSigningForm({
  report,
  onClose,
  onPaperDownload,
}: {
  report: ItmReport;
  onClose: () => void;
  onPaperDownload: () => void;
}) {
  const proposals = useItmReportSigningProposals(report.semester, true);
  const start = useStartItmReportSigning(report.semester);
  const [paper, setPaper] = useState<ReadonlySet<ItmReportSignerSlot>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const busy = start.isPending;
  useHoldOpen(busy);

  const loaded = proposals.data?.proposals;
  const lostSignatures = (report.signing?.slots ?? [])
    .filter((slot) => slot.state === 'signed')
    .map((slot) => slot.signer?.name || 'un semnatar');
  const inApp = (loaded ?? [])
    .filter((proposal) => proposal.signer && !paper.has(proposal.slot))
    .map((proposal) => proposal.slot);

  async function submit() {
    setFailure(null);
    try {
      await start.mutateAsync({ confirmed: inApp, replacingRound: report.signing?.round ?? null });
      toast.success('Am trimis cererile de semnare.');
      onClose();
    } catch (cause) {
      setFailure(reportFailure(cause, 'Nu am putut porni semnarea. Încearcă din nou.'));
    }
  }

  function choose(slot: ItmReportSignerSlot, place: Place) {
    setPaper((current) => {
      const next = new Set(current);
      if (place === 'paper') next.add(slot);
      else next.delete(slot);
      return next;
    });
  }

  return (
    <DialogContent
      showCloseButton={!busy}
      data-testid="itm-report-start-signing"
      className="sm:max-w-xl"
    >
      <DialogHeader>
        <DialogTitle>Pornește semnarea</DialogTitle>
        <DialogDescription>
          Raportul se semnează electronic, în PDF. Fiecare semnatar primește o cerere pe email și
          semnează din pagina Semnături.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="mt-5 grid gap-4">
        {proposals.isPending ? (
          <Skeleton className="h-36 w-full" />
        ) : proposals.isError ? (
          <LoadFailed
            error={proposals.error}
            busy={proposals.isFetching}
            onRetry={() => void proposals.refetch()}
          >
            Nu am putut afla cine poate semna.
          </LoadFailed>
        ) : (
          <>
            <ul className="grid rounded-md border">
              {proposals.data.proposals.map((proposal) => (
                <ProposalRow
                  key={proposal.slot}
                  proposal={proposal}
                  place={proposal.signer && !paper.has(proposal.slot) ? 'app' : 'paper'}
                  disabled={busy}
                  onPick={(place) => choose(proposal.slot, place)}
                />
              ))}
            </ul>
            {inApp.length > 0 && lostSignatures.length > 0 && (
              <Notice variant="warning" data-testid="itm-report-start-loses-signatures">
                {lostSignatures.length === 1 ? 'Semnătura dată' : 'Semnăturile date'} în aplicație
                de <Masked>{joined(lostSignatures)}</Masked> se anulează. Cine semnează în aplicație
                primește o cerere nouă și semnează din nou.
              </Notice>
            )}
            {inApp.length > 0 ? (
              <Notice variant="info">
                Se semnează raportul așa cum arată acum. Cât timp e în semnare, modelul nu se poate
                schimba. Dacă modifici ceva în raport, semnăturile deja date se anulează și semnarea
                trebuie reluată.
              </Notice>
            ) : (
              <p className="text-sm" data-testid="itm-report-start-paper-only">
                {proposals.data.proposals.some((proposal) => proposal.signer)
                  ? 'Niciun semnatar nu semnează în aplicație'
                  : 'Niciun semnatar nu poate semna în aplicație'}
                , așa că raportul se semnează pe hârtie, ca până acum. Descarcă PDF-ul și
                tipărește-l.
              </p>
            )}
          </>
        )}
      </DialogBody>
      {failure && (
        <Notice variant="destructive" data-testid="itm-report-start-error" className="mt-4">
          {failure}
        </Notice>
      )}
      <DialogFooter className="mt-6">
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
          Renunță
        </Button>
        {loaded && inApp.length === 0 ? (
          <Button
            type="button"
            data-testid="itm-report-start-paper"
            onClick={() => {
              onPaperDownload();
              onClose();
            }}
          >
            <FileDown aria-hidden="true" />
            Descarcă PDF pentru hârtie
          </Button>
        ) : (
          <Button
            type="button"
            data-testid="itm-report-start-confirm"
            disabled={busy || !loaded}
            onClick={() => void submit()}
          >
            <PenLine aria-hidden="true" />
            {busy ? 'Se pornește…' : 'Pornește semnarea'}
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  );
}

function ProposalRow({
  proposal,
  place,
  disabled,
  onPick,
}: {
  proposal: ItmReportSigningProposal;
  place: Place;
  disabled: boolean;
  onPick: (place: Place) => void;
}) {
  const { slot, signer } = proposal;
  const name = signer?.name || proposal.printedName;
  const id = `itm-report-place-${slot}`;
  return (
    <li
      data-testid="itm-report-proposal"
      data-slot={slot}
      className="grid gap-3 border-b px-4 py-3.5 text-sm last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6"
    >
      <div className="grid min-w-0 gap-0.5">
        <span className="text-section-tab-foreground">{itmReportSignerSlotLabels[slot]}</span>
        <span className="font-medium break-words">
          {name ? <Masked>{name}</Masked> : 'Fără nume'}
        </span>
        {signer ? (
          signer.email && <span className="break-words text-muted-foreground">{signer.email}</span>
        ) : (
          <span className="text-muted-foreground" data-testid="itm-report-proposal-reason">
            <Unmatched proposal={proposal} name={name} />
          </span>
        )}
      </div>
      <Segmented
        id={id}
        name={id}
        label={`Cum semnează ${itmReportSignerSlotLabels[slot].toLocaleLowerCase('ro')}`}
        options={placeOptions}
        value={place}
        disabled={disabled || !signer}
        testIdPrefix={id}
        onPick={onPick}
      />
    </li>
  );
}

const fixLink = 'text-foreground underline underline-offset-4';

function Unmatched({
  proposal,
  name,
}: {
  proposal: ItmReportSigningProposal;
  name: string | null;
}) {
  if (proposal.slot === 'head_of_service') {
    return (
      <>
        Conducătorul serviciului nu e ales dintre membrii echipei în Abilitări, așa că va semna pe
        hârtie.{' '}
        <Link to="/organizatie/abilitari" search={{ focus: 'head-of-service' }} className={fixLink}>
          Alege-l în Abilitări
        </Link>
      </>
    );
  }
  if (proposal.unmatched === 'no_name' || !name) {
    return (
      <>
        Reprezentantul legal nu e completat în Date firmă, așa că raportul nu are încă un titular.{' '}
        <Link
          to="/organizatie/date-firma"
          search={{ focus: 'representative-name' }}
          className={fixLink}
        >
          Completează în Date firmă
        </Link>
      </>
    );
  }
  return (
    <>
      {proposal.unmatched === 'several_members'
        ? maskPeople`În echipă sunt mai mulți membri cu numele ${name} și nu știm care dintre ei e titularul, așa că va semna pe hârtie.`
        : maskPeople`Niciun membru al echipei nu se numește ${name}, așa că va semna pe hârtie.`}{' '}
      <Link
        to="/organizatie/date-firma"
        search={{ focus: 'representative-name' }}
        className={fixLink}
      >
        Verifică numele în Date firmă
      </Link>
    </>
  );
}
