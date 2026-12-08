import { ExternalLink } from 'lucide-react';

import { SummaryList, SummaryRow } from '@/features/clients/details/summary-list';

import { caseDocumentTitles } from '../work-accident-labels';
import { WorkerFactsBlock } from '../worker-facts';
import { CaseDocumentLine } from './case-document-line';
import { StepActions, type StepBodyProps, StepSendings, StepText } from './step-parts';

export function CommunicationStep(props: StepBodyProps) {
  return (
    <>
      <WorkerFactsBlock accident={props.accident} readOnly={props.readOnly} />
      <CaseDocumentLine
        accident={props.accident}
        readOnly={props.readOnly}
        typeKey="accident_communication"
        name={caseDocumentTitles.accident_communication}
      />
      <ItmContact itm={props.itm} seatItm={props.seatItm} itmFromSeat={props.itmFromSeat} />
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}

function ItmContact({
  itm,
  seatItm,
  itmFromSeat,
}: Pick<StepBodyProps, 'itm' | 'seatItm' | 'itmFromSeat'>) {
  if (!itm) {
    return (
      <StepText>
        Nu știm județul locului unde s-a petrecut evenimentul și nici pe al sediului clientului, așa
        că nu știm la ce ITM se trimite comunicarea. Completează județul în datele evenimentului.
      </StepText>
    );
  }
  return (
    <div data-testid="work-accident-itm" className="grid gap-2">
      <p className="text-sm font-medium">{itm.name}</p>
      {itmFromSeat && (
        <StepText>
          <span data-testid="work-accident-itm-from-seat">
            Locul evenimentului nu are județul completat, așa că arătăm ITM-ul sediului.
          </span>
        </StepText>
      )}
      {seatItm && (
        <p className="text-sm text-muted-foreground" data-testid="work-accident-seat-itm">
          ITM-ul sediului: {seatItm.name}
        </p>
      )}
      <SummaryList>
        {itm.eventFormUrl && (
          <SummaryRow label="Formularul online" testId="work-accident-itm-form">
            <a
              href={itm.eventFormUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-[3px]"
            >
              Comunicare eveniment
              <ExternalLink aria-hidden="true" className="size-3.5" />
              <span className="sr-only">(se deschide într-o filă nouă)</span>
            </a>
            {itm.eventFormNeedsEmployerAccount && (
              <span className="block text-muted-foreground">
                Se deschide după intrarea în contul de angajator al clientului.
              </span>
            )}
          </SummaryRow>
        )}
        {itm.email && (
          <SummaryRow label="Email" testId="work-accident-itm-email">
            <a href={`mailto:${itm.email}`} className="underline underline-offset-[3px]">
              {itm.email}
            </a>
          </SummaryRow>
        )}
        <SummaryRow label="Telefon" testId="work-accident-itm-phone">
          {itm.phone}
        </SummaryRow>
        {itm.address && (
          <SummaryRow label="Adresa" testId="work-accident-itm-address">
            {itm.address}
          </SummaryRow>
        )}
      </SummaryList>
    </div>
  );
}
