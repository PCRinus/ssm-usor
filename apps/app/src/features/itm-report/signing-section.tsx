import {
  type ItmReport,
  itmReportSignerSlotLabels,
  type ItmReportSigning,
  type ItmReportSigningSlot,
  type ItmReportVoidedSigning,
} from '@ssm-usor/contracts';
import { Button } from '@ssm-usor/ui/components/button';
import { Notice } from '@ssm-usor/ui/components/notice';
import { Link } from '@tanstack/react-router';
import { PenLine } from 'lucide-react';

import { Masked } from '@/components/replay';
import { useAuth } from '@/features/auth/auth-context';

import { dayAndTime, signerName, type SigningStage, voidedSummary } from './signing-state';

export function VoidedNotice({ voided }: { voided: ItmReportVoidedSigning }) {
  const summary = voidedSummary(voided);
  return (
    <Notice variant="warning" title="Semnăturile au fost anulate" data-testid="itm-report-voided">
      Raportul a fost modificat pe {dayAndTime(voided.voidedAt)}, în timpul semnării, așa că{' '}
      {summary ? <Masked>{summary}</Masked> : 'semnarea a fost anulată'}. Pornește din nou semnarea
      când raportul e gata.
    </Notice>
  );
}

export function SignerRows({
  report,
  signing,
  stage,
}: {
  report: ItmReport;
  signing: ItmReportSigning;
  stage: SigningStage;
}) {
  const { session } = useAuth();
  const me = session?.user.id;
  return (
    <ul className="grid border-t border-row-rule text-sm" data-testid="itm-report-signers">
      {signing.slots.map((slot) => (
        <SignerRow
          key={slot.slot}
          report={report}
          slot={slot}
          startedAt={signing.startedAt}
          stage={stage}
          mine={Boolean(me) && slot.signer?.accountId === me}
        />
      ))}
    </ul>
  );
}

function SignerRow({
  report,
  slot,
  startedAt,
  stage,
  mine,
}: {
  report: ItmReport;
  slot: ItmReportSigningSlot;
  startedAt: string;
  stage: SigningStage;
  mine: boolean;
}) {
  const name = signerName(report, slot);
  return (
    <li
      data-testid="itm-report-signer"
      data-slot={slot.slot}
      data-state={slot.state}
      className="grid gap-x-6 gap-y-2 border-b border-row-rule py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-center"
    >
      <div className="grid gap-0.5">
        <span className="font-medium">
          {name ? <Masked>{name}</Masked> : 'Fără nume'}
          {mine && ' (tu)'}
        </span>
        <span className="text-muted-foreground">{itmReportSignerSlotLabels[slot.slot]}</span>
      </div>
      <div className="grid gap-0.5" data-testid="itm-report-signer-state">
        {slot.state === 'signed' ? (
          <>
            <span className="font-medium text-success-foreground">Semnat</span>
            <span className="text-muted-foreground tabular-nums">
              pe {dayAndTime(slot.signedAt!)}
            </span>
          </>
        ) : slot.state === 'pending' ? (
          <>
            <span className="font-medium">
              {mine ? 'Așteaptă semnătura ta' : 'Așteaptă semnătura'}
            </span>
            <span className="text-muted-foreground tabular-nums">
              cerere trimisă pe {dayAndTime(startedAt)}
            </span>
          </>
        ) : (
          <>
            <span className="font-medium">Pe hârtie</span>
            <span className="text-muted-foreground">
              {stage === 'waiting'
                ? 'semnează pe raportul tipărit, după ce se termină semnarea în aplicație'
                : 'semnează pe raportul tipărit'}
            </span>
          </>
        )}
      </div>
      {mine && slot.state === 'pending' ? (
        <Button
          variant="secondary"
          size="sm"
          className="max-sm:w-full"
          data-testid="itm-report-sign-mine"
          asChild
        >
          <Link to="/semnaturi">
            <PenLine aria-hidden="true" />
            Semnează în Semnături
          </Link>
        </Button>
      ) : (
        <span className="max-sm:hidden" />
      )}
    </li>
  );
}
