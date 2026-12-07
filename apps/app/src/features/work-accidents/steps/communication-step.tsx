import { WorkerFactsBlock } from '../worker-facts';
import { StepActions, type StepBodyProps, StepDocument, StepSendings } from './step-parts';

export function CommunicationStep(props: StepBodyProps) {
  return (
    <>
      <WorkerFactsBlock accident={props.accident} readOnly={props.readOnly} />
      <StepDocument name="Comunicarea evenimentului (anexa 13)" />
      <StepSendings {...props} />
      <StepActions {...props} recipient={props.itm?.name ?? 'ITM'} />
    </>
  );
}
