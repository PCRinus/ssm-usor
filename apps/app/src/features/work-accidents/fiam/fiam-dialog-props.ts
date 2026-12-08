import type { AccidentCase } from '../steps/step-parts';
import type { Victim } from '../victim-input';

export type FiamDialogProps = {
  accident: AccidentCase;
  victim: Victim;
  // A draft generated earlier keeps the data it was generated with.
  draftExists: boolean;
  onClose: () => void;
};
